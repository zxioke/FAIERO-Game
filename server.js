const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const os = require('os');

// Load .env (simple parser, no extra dependency)
(() => {
  try {
    const envPath = path.join(__dirname, '.env');
    if (!fsSync.existsSync(envPath)) return;
    const content = fsSync.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch (_) { /* ignore */ }
})();

// Node 16 compatibility: polyfill fetch (also used server-side by ai-service)
if (typeof fetch === 'undefined') {
  global.fetch = (...args) => import('node-fetch').then(({ default: fetch }) => fetch(...args));
}

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// 数据目录
const DATA_DIR = path.join(__dirname, 'data');
const IMAGES_DIR = path.join(__dirname, 'data', 'images');

// 中间件
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// 禁止静态资源缓存，避免不同设备缓存不同版本页面
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

app.use(express.static('.'));
// 提供图片访问服务
app.use('/images', express.static(IMAGES_DIR));

// 根路径兜底 -> index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// 内存中的房间数据
const rooms = new Map();
const userCursors = new Map(); // 存储用户光标位置

// 确保数据目录存在
async function ensureDataDir() {
  try {
    await fs.access(DATA_DIR);
  } catch {
    await fs.mkdir(DATA_DIR, { recursive: true });
  }
}

// 确保图片目录存在
async function ensureImagesDir(roomId, characterType, characterId = null) {
  try {
    let imagePath;
    if (characterType === 'hero' && characterId) {
      imagePath = path.join(IMAGES_DIR, `room_${roomId}`, 'heroes', `hero_${characterId}`);
    } else if (characterType === 'villain') {
      imagePath = path.join(IMAGES_DIR, `room_${roomId}`, 'villain');
    } else if (characterType === 'weapon') {
      imagePath = path.join(IMAGES_DIR, `room_${roomId}`, 'weapon');
    } else {
      imagePath = path.join(IMAGES_DIR, `room_${roomId}`);
    }
    
    await fs.mkdir(imagePath, { recursive: true });
    return imagePath;
  } catch (error) {
    console.error('创建图片目录失败:', error);
    throw error;
  }
}

// 确保房间的完整文件夹结构存在
async function ensureRoomDirectories(roomId) {
  try {
    // 确保数据目录存在
    await ensureDataDir();
    
    // 确保房间的图片目录结构存在
    const roomImageDir = path.join(IMAGES_DIR, `room_${roomId}`);
    await fs.mkdir(roomImageDir, { recursive: true });
    
    // 创建英雄目录（为3个英雄预创建）
    const heroesDir = path.join(roomImageDir, 'heroes');
    await fs.mkdir(heroesDir, { recursive: true });
    for (let i = 1; i <= 3; i++) {
      const heroDir = path.join(heroesDir, `hero_${i}`);
      await fs.mkdir(heroDir, { recursive: true });
      // 为每个英雄创建uploads子目录
      const heroUploadsDir = path.join(heroDir, 'uploads');
      await fs.mkdir(heroUploadsDir, { recursive: true });
    }
    
    // 创建反派目录
    const villainDir = path.join(roomImageDir, 'villain');
    await fs.mkdir(villainDir, { recursive: true });
    const villainUploadsDir = path.join(villainDir, 'uploads');
    await fs.mkdir(villainUploadsDir, { recursive: true });
    
    // 创建武器目录
    const weaponDir = path.join(roomImageDir, 'weapon');
    await fs.mkdir(weaponDir, { recursive: true });
    const weaponUploadsDir = path.join(weaponDir, 'uploads');
    await fs.mkdir(weaponUploadsDir, { recursive: true });
    
    console.log(`房间 ${roomId} 的文件夹结构已创建完成`);
  } catch (error) {
    console.error(`创建房间 ${roomId} 文件夹结构失败:`, error);
    throw error;
  }
}

// 自动加载已存在的图片文件
async function autoLoadExistingImages(roomId, roomData) {
  try {
    const roomImageDir = path.join(IMAGES_DIR, `room_${roomId}`);
    
    // 检查房间图片目录是否存在
    try {
      await fs.access(roomImageDir);
    } catch {
      // 目录不存在，无需加载
      return;
    }
    
    // 加载英雄图片
    for (let i = 1; i <= 3; i++) {
      const heroDir = path.join(roomImageDir, 'heroes', `hero_${i}`);
      try {
        await fs.access(heroDir);
        const heroImages = await loadImagesFromDirectory(heroDir, roomId, 'hero', i);
        if (heroImages.uploaded) {
          roomData.heroes[i].image = heroImages.uploaded;
        }
        if (heroImages.generated) {
          roomData.heroes[i].generatedImage = heroImages.generated;
        }
      } catch {
        // 英雄目录不存在，跳过
      }
    }
    
    // 加载反派图片
    const villainDir = path.join(roomImageDir, 'villain');
    try {
      await fs.access(villainDir);
      const villainImages = await loadImagesFromDirectory(villainDir, roomId, 'villain');
      if (villainImages.uploaded) {
        roomData.villain.image = villainImages.uploaded;
      }
      if (villainImages.generated) {
        roomData.villain.generatedImage = villainImages.generated;
      }
    } catch {
      // 反派目录不存在，跳过
    }
    
    // 加载武器图片
    const weaponDir = path.join(roomImageDir, 'weapon');
    try {
      await fs.access(weaponDir);
      const weaponImages = await loadImagesFromDirectory(weaponDir, roomId, 'weapon');
      if (weaponImages.uploaded) {
        roomData.weapon.image = weaponImages.uploaded;
      }
      if (weaponImages.generated) {
        roomData.weapon.generatedImage = weaponImages.generated;
      }
    } catch {
      // 武器目录不存在，跳过
    }
    
    console.log(`房间 ${roomId} 已自动加载现有图片记录`);
  } catch (error) {
    console.error(`自动加载房间 ${roomId} 图片失败:`, error);
  }
}

// 从目录加载图片文件
async function loadImagesFromDirectory(dirPath, roomId, characterType, characterId = null) {
  const result = { uploaded: null, generated: null };
  
  try {
    // 检查uploads子目录中的上传图片
    const uploadsDir = path.join(dirPath, 'uploads');
    try {
      const uploadFiles = await fs.readdir(uploadsDir);
      const imageFiles = uploadFiles.filter(file => 
        /\.(jpg|jpeg|png|gif|webp)$/i.test(file)
      );
      
      if (imageFiles.length > 0) {
        // 取最新的图片文件
        const latestFile = imageFiles.sort().pop();
        const relativePath = path.relative(IMAGES_DIR, path.join(uploadsDir, latestFile)).replace(/\\/g, '/');
        result.uploaded = `/images/${relativePath}`;
      }
    } catch {
      // uploads目录不存在或无法读取
    }
    
    // 检查主目录中的生成图片
    try {
      const mainFiles = await fs.readdir(dirPath);
      const imageFiles = mainFiles.filter(file => 
        /\.(jpg|jpeg|png|gif|webp)$/i.test(file) && !file.includes('upload')
      );
      
      if (imageFiles.length > 0) {
        // 取最新的图片文件
        const latestFile = imageFiles.sort().pop();
        const relativePath = path.relative(IMAGES_DIR, path.join(dirPath, latestFile)).replace(/\\/g, '/');
        result.generated = `/images/${relativePath}`;
      }
    } catch {
      // 主目录无法读取
    }
    
  } catch (error) {
    console.error(`加载目录 ${dirPath} 中的图片失败:`, error);
  }
  
  return result;
}

// 保存图片到本地文件
async function saveImageToFile(imageUrl, roomId, characterType, characterId = null, filename = null, isUpload = false) {
  try {
    console.log('开始保存图片:', { imageUrl: imageUrl.substring(0, 100) + '...', roomId, characterType, characterId, filename, isUpload });
    
    if (!imageUrl || (!imageUrl.startsWith('http') && !imageUrl.startsWith('data:'))) {
      console.log('无效的图片URL，跳过保存:', imageUrl);
      return imageUrl; // 如果不是有效的图片URL，直接返回
    }
    
    // 跳过真正的placeholder图片的保存，但允许模拟生成的图片保存
    if (imageUrl.includes('via.placeholder.com')) {
      console.log('跳过placeholder图片保存:', imageUrl);
      return imageUrl;
    }
    
    let imagePath = await ensureImagesDir(roomId, characterType, characterId);
    
    // 如果是上传的图片，创建uploads子目录
    if (isUpload) {
      imagePath = path.join(imagePath, 'uploads');
      await fs.mkdir(imagePath, { recursive: true });
    }
    
    console.log('图片保存目录:', imagePath);
    
    const timestamp = Date.now();
    // 根据 dataURL/URL 推断扩展名，默认 png
    let ext = 'png';
    let base64Payload = null;
    if (imageUrl.startsWith('data:')) {
      const commaIndex = imageUrl.indexOf(',');
      if (commaIndex === -1) {
        throw new Error('Invalid data URL: missing comma separator');
      }
      const metadata = imageUrl.substring(0, commaIndex);
      const metaMatch = metadata.match(/^data:(image\/[a-z0-9.+-]+)(;.*)?$/i);
      if (metaMatch && metaMatch[1]) {
        let subtype = metaMatch[1].split('/')[1].toLowerCase();
        if (subtype) {
          if (subtype.includes('+')) {
            subtype = subtype.split('+')[0];
          }
          if (subtype === 'jpeg') subtype = 'jpg';
          const allowed = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
          ext = allowed.has(subtype) ? (subtype === 'jpeg' ? 'jpg' : subtype) : 'png';
        }
      }
      base64Payload = imageUrl.substring(commaIndex + 1).replace(/\s/g, '');
      if (!base64Payload) {
        throw new Error('Invalid data URL: missing image data');
      }
    } else {
      const urlLower = imageUrl.toLowerCase();
      if (urlLower.includes('.jpg') || urlLower.includes('.jpeg')) ext = 'jpg';
      else if (urlLower.includes('.webp')) ext = 'webp';
      else if (urlLower.includes('.gif')) ext = 'gif';
      else if (urlLower.includes('.png')) ext = 'png';
    }
    const imageFilename = filename || `${characterType}_${timestamp}.${ext}`;
    const fullPath = path.join(imagePath, imageFilename);
    console.log('图片完整保存路径:', fullPath);
    
    if (imageUrl.startsWith('data:')) {
      // 处理base64图片
      console.log('处理base64图片');
      const buffer = Buffer.from(base64Payload, 'base64');
      await fs.writeFile(fullPath, buffer);
    } else {
      // 处理HTTP URL图片，添加重试机制
      console.log('开始下载HTTP图片:', imageUrl.substring(0, 100) + '...');
      
      let retries = 3;
      let response;
      
      while (retries > 0) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 60000); // 60秒超时
          
          response = await fetch(imageUrl, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
          });
          
          clearTimeout(timeoutId);
          
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          
          console.log('图片下载成功，开始写入文件');
          const buffer = await response.arrayBuffer();
          await fs.writeFile(fullPath, Buffer.from(buffer));
          console.log('图片文件写入完成');
          break;
          
        } catch (error) {
          retries--;
          console.log(`图片下载失败，剩余重试次数: ${retries}，错误:`, error.message);
          
          if (retries === 0) {
            throw error;
          }
          
          // 等待2秒后重试
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
    }
    
    // 返回相对于images目录的路径，用于Web访问
    const relativePath = path.relative(IMAGES_DIR, fullPath).replace(/\\/g, '/');
    const webPath = `/images/${relativePath}`;
    console.log('图片保存成功，Web访问路径:', webPath);
    return webPath;
    
  } catch (error) {
    console.error('保存图片失败:', error);
    console.error('错误详情:', error.message);
    console.error('错误堆栈:', error.stack);
    // 保存失败时返回 null，避免前端误用无效URL
    return null;
  }
}

// 保存房间数据到文件
async function saveRoomToFile(roomId, roomData) {
  try {
    await ensureDataDir();
    const filePath = path.join(DATA_DIR, `room_${roomId}.json`);
    await fs.writeFile(filePath, JSON.stringify(roomData, null, 2));
  } catch (error) {
    console.error('保存房间数据失败:', error);
  }
}

// 从文件加载房间数据
async function loadRoomFromFile(roomId) {
  try {
    const filePath = path.join(DATA_DIR, `room_${roomId}.json`);
    const data = await fs.readFile(filePath, 'utf8');
    const roomData = JSON.parse(data);
    
    // 自动获取并更新图片记录
    await autoLoadExistingImages(roomId, roomData);
    
    return roomData;
  } catch (error) {
    // 文件不存在或读取失败，创建新房间并自动获取已存在的内容
    const newRoomData = {
      id: roomId,
      players: {},
      heroes: {
        '1': { story: '', image: null, generatedImage: null, ownedBy: null },
        '2': { story: '', image: null, generatedImage: null, ownedBy: null },
        '3': { story: '', image: null, generatedImage: null, ownedBy: null }
      },
      sharedText: '',
      villain: { 
        stories: { '1': '', '2': '', '3': '' },
        completed: { '1': false, '2': false, '3': false },
        image: null, 
        generatedImage: null, 
        suggestions: [] 
      },
      weapon: { 
        stories: { '1': '', '2': '', '3': '' },
        completed: { '1': false, '2': false, '3': false },
        image: null, 
        generatedImage: null, 
        suggestions: [] 
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    // 即使是新房间，也尝试自动获取已存在的图片
    await autoLoadExistingImages(roomId, newRoomData);
    
    console.log(`新房间 ${roomId} 数据已初始化，已自动获取现有内容`);
    return newRoomData;
  }
}

// 获取或创建房间
async function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    const roomData = await loadRoomFromFile(roomId);
    
    // 确保新房间的文件夹结构存在
    await ensureRoomDirectories(roomId);
    
    rooms.set(roomId, roomData);
    
    // 如果是新创建的房间，保存初始数据
    if (roomData.createdAt === roomData.updatedAt) {
      await saveRoomToFile(roomId, roomData);
      console.log(`新房间 ${roomId} 已创建，文件夹结构和数据文件已初始化`);
    }
  }
  return rooms.get(roomId);
}

// WebSocket 连接处理
io.on('connection', (socket) => {
  console.log('用户连接:', socket.id);
  
  let currentRoom = null;
  let currentPlayer = null;

  // 加入房间
  socket.on('join-room', async (data) => {
    const { roomId, playerId, playerName } = data;
    
    try {
      // 离开之前的房间
      if (currentRoom) {
        socket.leave(currentRoom);
      }
      
      currentRoom = roomId;
      currentPlayer = playerId;
      
      // 加入新房间
      socket.join(roomId);
      
      // 获取或创建房间数据
      const room = await getOrCreateRoom(roomId);
      
      // 更新玩家信息
      room.players[playerId] = {
        id: playerId,
        name: playerName || `Player ${playerId}`,
        socketId: socket.id,
        online: true,
        joinedAt: new Date().toISOString()
      };
      
      room.updatedAt = new Date().toISOString();
      
      // 保存到文件
      await saveRoomToFile(roomId, room);
      
      // 发送房间数据给新加入的用户
      socket.emit('room-data', room);
      
      // 通知房间内其他用户
      socket.to(roomId).emit('player-joined', {
        playerId,
        playerName: room.players[playerId].name
      });
      
      // 发送当前在线玩家列表
      const onlinePlayers = Object.values(room.players).filter(p => p.online);
      io.to(roomId).emit('players-update', onlinePlayers);
      
      console.log(`玩家 ${playerId} 加入房间 ${roomId}`);
      
    } catch (error) {
      console.error('加入房间失败:', error);
      socket.emit('error', { message: 'Failed to join room' });
    }
  });

  // 共同编辑文本同步
  socket.on('text-change', async (data) => {
    if (!currentRoom) return;
    
    const { text, cursorPosition } = data;
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      room.sharedText = text;
      room.updatedAt = new Date().toISOString();
      
      // 保存到文件
      await saveRoomToFile(currentRoom, room);
      
      // 广播给房间内其他用户
      socket.to(currentRoom).emit('text-updated', {
        text,
        playerId: currentPlayer,
        cursorPosition
      });
      
    } catch (error) {
      console.error('文本同步失败:', error);
    }
  });

  // 光标位置同步
  socket.on('cursor-move', (data) => {
    if (!currentRoom || !currentPlayer) return;
    
    const { position, selection } = data;
    
    // 存储光标信息
    const cursorKey = `${currentRoom}_${currentPlayer}`;
    userCursors.set(cursorKey, {
      playerId: currentPlayer,
      position,
      selection,
      timestamp: Date.now()
    });
    
    // 广播给房间内其他用户
    socket.to(currentRoom).emit('cursor-updated', {
      playerId: currentPlayer,
      position,
      selection
    });
  });

  // 英雄数据更新
  socket.on('hero-update', async (data) => {
    if (!currentRoom) return;
    
    const { heroId, story, image, generatedImage, ownedBy } = data;
    console.log('收到英雄更新请求:', { heroId, hasStory: story !== undefined, hasImage: image !== undefined, hasGeneratedImage: generatedImage !== undefined, ownedBy });
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      if (story !== undefined) room.heroes[heroId].story = story;
      
      // 保存上传的图片
      if (image !== undefined) {
        console.log('开始保存英雄上传图片:', { heroId, imageType: typeof image, imageLength: image.length });
        const savedImagePath = await saveImageToFile(image, currentRoom, 'hero', heroId, `uploaded_${Date.now()}.png`, true);
        console.log('英雄上传图片保存完成:', { heroId, savedImagePath });
        room.heroes[heroId].image = savedImagePath;
      }
      
      // 保存生成的图片
      if (generatedImage !== undefined) {
        console.log('开始保存英雄生成图片:', { heroId, imageType: typeof generatedImage, imageLength: generatedImage.length });
        const savedImagePath = await saveImageToFile(generatedImage, currentRoom, 'hero', heroId, `generated_${Date.now()}.png`);
        console.log('英雄生成图片保存完成:', { heroId, savedImagePath });
        room.heroes[heroId].generatedImage = savedImagePath;
      }
      
      if (ownedBy !== undefined) room.heroes[heroId].ownedBy = ownedBy;
      
      room.updatedAt = new Date().toISOString();
      
      // 保存到文件
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播英雄更新到房间:', { currentRoom, heroId, heroData: room.heroes[heroId] });
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('hero-updated', {
        heroId,
        heroData: room.heroes[heroId],
        updatedBy: currentPlayer
      });
      
      // 广播房间数据更新，确保所有客户端及时获取最新的英雄数据
      io.to(currentRoom).emit('room-data', room);
      
    } catch (error) {
      console.error('英雄数据更新失败:', error);
      console.error('错误详情:', error.message);
      console.error('错误堆栈:', error.stack);
    }
  });

  // 反派数据更新
  socket.on('villain-update', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到反派更新请求:', JSON.stringify(data, null, 2));
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 确保villain对象存在
      if (!room.villain) {
        room.villain = {
          stories: { '1': '', '2': '', '3': '' },
          completed: { '1': false, '2': false, '3': false },
          image: null,
          generatedImage: null
        };
      }
      
      // 更新当前玩家的反派故事
      if (data.story !== undefined) {
        if (!room.villain.stories) room.villain.stories = {};
        room.villain.stories[String(currentPlayer)] = data.story;
      }
      
      // 保存反派上传的图片
      if (data.image !== undefined) {
        const savedImagePath = await saveImageToFile(data.image, currentRoom, 'villain', null, `uploaded_${Date.now()}.png`, true);
        room.villain.image = savedImagePath;
      }
      
      // 保存反派生成的图片
      if (data.generatedImage !== undefined) {
        const savedImagePath = await saveImageToFile(data.generatedImage, currentRoom, 'villain', null, `generated_${Date.now()}.png`);
        room.villain.generatedImage = savedImagePath;
      }
      
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播反派更新到房间:', currentRoom);
      
      // 广播给房间内所有用户（包括发送者）
      io.to(currentRoom).emit('villain-updated', {
        story: data.story,
        playerId: currentPlayer,
        villainData: room.villain,
        updatedBy: currentPlayer
      });
      
      // 广播房间数据更新，确保所有客户端及时获取最新的反派数据
      io.to(currentRoom).emit('room-data', room);
      
    } catch (error) {
      console.error('反派数据更新失败:', error);
    }
  });

  // 反派完成状态更新
  socket.on('villain-completion', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到反派完成状态更新:', JSON.stringify(data, null, 2));
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 确保villain对象存在
      if (!room.villain) {
        room.villain = {
          stories: { '1': '', '2': '', '3': '' },
          completed: { '1': false, '2': false, '3': false },
          image: null,
          generatedImage: null
        };
      }
      
      // 更新完成状态
      if (data.completed !== undefined) {
        if (!room.villain.completed) room.villain.completed = {};
        room.villain.completed[String(currentPlayer)] = data.completed;
        
        // 同时更新故事内容
        if (data.story) {
          if (!room.villain.stories) room.villain.stories = {};
          room.villain.stories[String(currentPlayer)] = data.story;
        }
      }
      
      // 检查是否所有玩家都完成了
      const completedPlayers = Object.keys(room.villain.completed).filter(playerId => room.villain.completed[playerId]);
      const allPlayersCompleted = completedPlayers.length >= 3;
      
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播反派完成状态到房间:', currentRoom);
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('villain-completion-updated', {
        playerId: currentPlayer,
        completed: data.completed,
        allPlayersCompleted: allPlayersCompleted,
        completedPlayers: completedPlayers
      });
      
    } catch (error) {
      console.error('反派完成状态更新失败:', error);
    }
  });

  // 生成反派AI建议（仅文本）
  socket.on('generate-villain-ai-suggestion', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到生成反派AI建议请求:', JSON.stringify(data, null, 2));
    
    try {
      const { heroStories, villainStories, allStories, localStorageId, timestamp } = data;
      
      if (!allStories || allStories.length === 0) {
        socket.emit('villain-ai-suggestion-generated', {
          error: 'No hero or villain stories found'
        });
        return;
      }
      
      // 保存玩家故事到服务器本地存储
      const serverStorageData = {
        timestamp: timestamp || new Date().toISOString(),
        roomId: currentRoom,
        localStorageId: localStorageId,
        heroStories: heroStories || [],
        villainStories: villainStories || [],
        allStories: allStories,
        heroCount: heroStories ? heroStories.length : 0,
        villainCount: villainStories ? villainStories.length : 0,
        totalCount: allStories.length
      };
      
      // 将数据保存到服务器文件系统
      const fs = require('fs').promises;
      const path = require('path');
      const storageDir = path.join(__dirname, 'villain-stories-storage');
      
      try {
        await fs.mkdir(storageDir, { recursive: true });
        const storageFile = path.join(storageDir, `${currentRoom}_${localStorageId || Date.now()}.json`);
        await fs.writeFile(storageFile, JSON.stringify(serverStorageData, null, 2));
        console.log('英雄和反派故事已保存到服务器存储:', storageFile);
      } catch (storageError) {
        console.error('保存故事到服务器存储失败:', storageError);
      }
      
      // Build new AI prompt including hero stories and villain stories
      let heroStoriesText = '';
      if (heroStories && heroStories.length > 0) {
        heroStoriesText = '[Hero Stories]\n' + heroStories.map(s => `Hero ${s.playerId}: ${s.story}`).join('\n\n');
      }

      let villainStoriesText = '';
      if (villainStories && villainStories.length > 0) {
        villainStoriesText = '[Villain Stories]\n' + villainStories.map(s => `Villain ${s.playerId}: ${s.story}`).join('\n\n');
      }

      const enhancedPrompt = `
Room ID: ${currentRoom}
Timestamp: ${timestamp}
Hero story count: ${heroStories ? heroStories.length : 0}
Villain story count: ${villainStories ? villainStories.length : 0}
Local storage ID: ${localStorageId}

${heroStoriesText}

${villainStoriesText}

Based on the [Hero Stories] written by all players and the [Villain Stories] written by all players, select a villain you think is most suitable and provide corresponding story writing suggestions, such as explaining why this villain fits and what kind of story this villain can develop with the heroes. Always respond in the same language as the user input.`;
      
      // 调用AI服务生成更准确的建议
      let aiSuggestion;
      try {
        const AIService = require('./ai-service.js');
        const { AI_CONFIG } = require('./ai-config.js');
        const aiService = new AIService();
        aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);
        
        // 使用AI服务生成建议，使用villain类型以获取正确的系统prompt
        aiSuggestion = await aiService.generateTextSuggestion(enhancedPrompt, 'villain');
        
        console.log('AI服务生成的反派建议:', aiSuggestion);
      } catch (aiError) {
        console.error('AI服务生成建议失败，使用默认建议:', aiError);
        const heroCount = heroStories ? heroStories.length : 0;
        const villainCount = villainStories ? villainStories.length : 0;
        aiSuggestion = `Based on the analysis of ${heroCount} hero stories and ${villainCount} villain stories, I recommend the following villain setup:\n\n**Recommended Villain**: Considering the characteristics of each villain story, choose the villain that creates the most dramatic conflict and forms a striking contrast with the heroes.\n\n**Story Development Suggestions**:\n1. This villain should form a strong contrast with the heroes' backgrounds\n2. Possess abilities that challenge the heroes' core values\n3. Have complex motivations beyond pure evil\n4. Drive the entire story toward its climax\n\n**Story Arc with the Heroes**: Design conflicts around the heroes' weaknesses and growth needs, making this villain the greatest challenge the heroes must face and overcome.\n\nStorage info: Room ${currentRoom}, ${heroCount} hero stories and ${villainCount} villain stories saved to local storage (ID: ${localStorageId})`;
      }
      
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间数据
      if (!room.villain) {
        room.villain = {
          stories: {},
          completed: {},
          image: null,
          generatedImage: null
        };
      }
      
      room.villain.aiSuggestion = aiSuggestion;
      room.villain.localStorageId = localStorageId;
      room.villain.lastAiSuggestionTime = timestamp;
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播反派AI建议到房间:', currentRoom);
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('villain-ai-suggestion-generated', {
        aiSuggestion: aiSuggestion,
        localStorageId: localStorageId,
        storageConfirmed: true
      });
      
    } catch (error) {
      console.error('生成反派AI建议失败:', error);
      socket.emit('villain-ai-suggestion-generated', {
        error: 'Generation failed, please retry'
      });
    }
  });

  // 生成反派建议和图片
  socket.on('generate-villain-suggestion', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到生成反派建议请求:', JSON.stringify(data, null, 2));
    
    try {
      const { stories } = data;
      
      if (!stories || stories.length === 0) {
        socket.emit('villain-suggestion-generated', {
          error: 'No villain stories found'
        });
        return;
      }
      
      // 生成AI建议
      const allStories = stories.map(s => `Player ${s.playerId}: ${s.story}`).join('\n\n');
      const aiSuggestion = `Based on all players' villain stories, AI suggests selecting the most dramatic and creative story for image generation. These stories all showcase unique villain traits and backgrounds.`;
      
      // 随机选择一个玩家的故事
      const selectedVillain = stories[Math.floor(Math.random() * stories.length)];
      
      // 调用AI服务生成图像
      let generatedImageUrl;
      try {
        // 构建图像生成提示词
        const imagePrompt = `${selectedVillain.story} - villain character, sinister, menacing, dark style`;
        
        // 调用真正的AI图像生成服务
        const AIService = require('./ai-service.js');
        const { AI_CONFIG } = require('./ai-config.js');
        const aiService = new AIService();
        
        // 配置AI服务
        aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);
        
        generatedImageUrl = await aiService.generateImage(imagePrompt, 'villain', '1:1');
        
        console.log('生成的反派图片URL:', generatedImageUrl);
        
        // 检查是否是真正的placeholder图片，如果是则设置为null
        if (generatedImageUrl && generatedImageUrl.includes('via.placeholder.com')) {
          console.log('检测到placeholder图片，设置为null避免404错误');
          generatedImageUrl = null;
        }
      } catch (error) {
        console.error('图像生成失败:', error);
        generatedImageUrl = null; // 生成失败时设置为null
      }
      
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间数据
      if (!room.villain) {
        room.villain = {
          stories: {},
          completed: {},
          image: null,
          generatedImage: null
        };
      }
      
      room.villain.aiSuggestion = aiSuggestion;
      room.villain.selectedVillain = selectedVillain;
      room.villain.generatedImage = generatedImageUrl;
      
      console.log('准备自动保存反派生成图片:', generatedImageUrl ? generatedImageUrl.substring(0, 100) + '...' : 'null');
      
      // 自动保存生成的图片到本地文件系统
      let savedImagePath = null;
      if (generatedImageUrl && (generatedImageUrl.startsWith('http') || generatedImageUrl.startsWith('data:'))) {
        console.log('开始执行反派图片自动保存逻辑');
        try {
          savedImagePath = await saveImageToFile(generatedImageUrl, currentRoom, 'villain', null, `generated_${Date.now()}.png`);
          console.log('反派生成图片已自动保存到本地:', savedImagePath);
          room.villain.image = savedImagePath; // 同时更新image字段
        } catch (error) {
          console.error('自动保存反派生成图片失败:', error);
        }
      } else {
        console.log('跳过反派图片自动保存，原因: 图片生成失败或无效的图片URL');
      }
      
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播反派AI建议到房间:', currentRoom);
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('villain-suggestion-generated', {
        aiSuggestion: aiSuggestion,
        selectedVillain: selectedVillain,
        generatedImageUrl: savedImagePath || generatedImageUrl // 优先使用本地保存的路径
      });
      
      // 广播房间数据更新，确保所有客户端及时获取最新的反派数据
      io.to(currentRoom).emit('room-data', room);
      
    } catch (error) {
      console.error('生成反派建议失败:', error);
      socket.emit('villain-suggestion-generated', {
        error: 'Generation failed, please retry'
      });
    }
  });

  // 生成武器AI建议（仅建议，不生成图片）
  socket.on('generate-weapon-ai-suggestion', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到生成武器AI建议请求:', JSON.stringify(data, null, 2));
    
    try {
      const { heroStories, villainStories, weaponStories, allStories, localStorageId, timestamp } = data;
      
      if (!allStories || allStories.length === 0) {
        socket.emit('weapon-ai-suggestion-generated', {
          error: 'No hero, villain, or weapon stories found'
        });
        return;
      }
      
      // 保存玩家故事到服务器本地存储
      const serverStorageData = {
        timestamp: timestamp || new Date().toISOString(),
        roomId: currentRoom,
        localStorageId: localStorageId,
        heroStories: heroStories || [],
        villainStories: villainStories || [],
        weaponStories: weaponStories || [],
        allStories: allStories,
        heroCount: heroStories ? heroStories.length : 0,
        villainCount: villainStories ? villainStories.length : 0,
        weaponCount: weaponStories ? weaponStories.length : 0,
        totalCount: allStories.length
      };
      
      // 将数据保存到服务器文件系统
      const fs = require('fs').promises;
      const path = require('path');
      const storageDir = path.join(__dirname, 'weapon-stories-storage');
      
      try {
        await fs.mkdir(storageDir, { recursive: true });
        const storageFile = path.join(storageDir, `${currentRoom}_${localStorageId || Date.now()}.json`);
        await fs.writeFile(storageFile, JSON.stringify(serverStorageData, null, 2));
        console.log('英雄、反派和武器故事已保存到服务器存储:', storageFile);
      } catch (storageError) {
        console.error('保存故事到服务器存储失败:', storageError);
      }
      
      // 构建新的AI提示词，包含英雄故事、反派故事和武器故事
      let heroStoriesText = '';
      if (heroStories && heroStories.length > 0) {
        heroStoriesText = '[Hero Stories]\n' + heroStories.map(s => `Hero ${s.playerId}: ${s.story}`).join('\n\n');
      }
      
      let villainStoriesText = '';
      if (villainStories && villainStories.length > 0) {
        villainStoriesText = '[Villain Stories]\n' + villainStories.map(s => `Villain ${s.playerId}: ${s.story}`).join('\n\n');
      }

      let weaponStoriesText = '';
      if (weaponStories && weaponStories.length > 0) {
        weaponStoriesText = '[Weapon Stories]\n' + weaponStories.map(s => `Weapon ${s.playerId}: ${s.story}`).join('\n\n');
      }

      const enhancedPrompt = `
Room ID: ${currentRoom}
Timestamp: ${timestamp}
Hero story count: ${heroStories ? heroStories.length : 0}
Villain story count: ${villainStories ? villainStories.length : 0}
Weapon story count: ${weaponStories ? weaponStories.length : 0}
Local storage ID: ${localStorageId}

${heroStoriesText}

${villainStoriesText}

${weaponStoriesText}

Based on the [Hero Stories] written by all players, the AI-selected [Villain Story], and the [Weapon Stories] written by all players, select a weapon you think is most suitable and provide corresponding story writing suggestions, such as explaining why this weapon fits and what kind of story this weapon can enable. Always respond in the same language as the user input.`;
      
      // 调用AI服务生成更准确的建议
      let aiSuggestion;
      try {
        const AIService = require('./ai-service.js');
        const { AI_CONFIG } = require('./ai-config.js');
        const aiService = new AIService();
        aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);
        
        // 使用AI服务生成建议，使用weapon类型以获取正确的系统prompt
        aiSuggestion = await aiService.generateTextSuggestion(enhancedPrompt, 'weapon');
        
        console.log('AI服务生成的武器建议:', aiSuggestion);
      } catch (aiError) {
        console.error('AI服务生成建议失败，使用默认建议:', aiError);
        const heroCount = heroStories ? heroStories.length : 0;
        const villainCount = villainStories ? villainStories.length : 0;
        const weaponCount = weaponStories ? weaponStories.length : 0;
        aiSuggestion = `Based on the analysis of ${heroCount} hero stories, ${villainCount} villain stories, and ${weaponCount} weapon stories, I recommend the following weapon setup:\n\n**Recommended Weapon**: Considering the characteristics of each weapon story, choose the weapon that best matches the heroes' abilities and the villain's traits.\n\n**Story Development Suggestions**:\n1. This weapon should perfectly complement the heroes' abilities\n2. Possess special functions capable of countering the villain's threat\n3. Carry deep symbolic meaning and historical background\n4. Drive the heroes' growth and story development\n\n**Integration with the Story**: Design plot points around the weapon's acquisition, mastery, and use, making this weapon a vital link in the conflict between heroes and villain.\n\nStorage info: Room ${currentRoom}, ${heroCount} hero stories, ${villainCount} villain stories, and ${weaponCount} weapon stories saved to local storage (ID: ${localStorageId})`;
      }
      
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间数据
      if (!room.weapon) {
        room.weapon = {
          stories: {},
          completed: {},
          image: null,
          generatedImage: null,
          suggestions: []
        };
      }
      
      room.weapon.aiSuggestion = aiSuggestion;
      room.weapon.localStorageId = localStorageId;
      room.weapon.lastAiSuggestionTime = timestamp;
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播武器AI建议到房间:', currentRoom);
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('weapon-ai-suggestion-generated', {
        aiSuggestion: aiSuggestion,
        localStorageId: localStorageId,
        storageConfirmed: true
      });
      
    } catch (error) {
      console.error('生成武器AI建议失败:', error);
      socket.emit('weapon-ai-suggestion-generated', {
        error: 'Generation failed, please retry'
      });
    }
  });
  
  // AI建议生成事件
  socket.on('ai-suggestion-generated', async (data) => {
    if (!currentRoom) return;
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间的AI建议状态
      if (!room.villain) {
        room.villain = {};
      }
      
      room.villain.aiSuggestionGenerated = data.aiSuggestionGenerated;
      room.villain.aiSuggestion = data.aiSuggestion;
      room.villain.selectedVillain = data.selectedVillain;
      room.villain.generatedImageUrl = data.generatedImageUrl;
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      // 广播给房间内所有其他用户
      socket.to(currentRoom).emit('ai-suggestion-generated', {
        playerId: currentPlayer,
        aiSuggestionGenerated: data.aiSuggestionGenerated,
        aiSuggestion: data.aiSuggestion,
        selectedVillain: data.selectedVillain,
        generatedImageUrl: data.generatedImageUrl
      });
      
    } catch (error) {
      console.error('AI建议生成事件处理失败:', error);
    }
  });
  
  // 反派图片确认事件
  socket.on('villain-image-confirmed', async (data) => {
    if (!currentRoom) return;
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间的反派图片
      if (!room.villain) {
        room.villain = {};
      }
      
      let finalImageUrl = data.confirmedImage;
      
      // 检查是否是placeholder图片，如果是则重新生成
      if (finalImageUrl && (finalImageUrl.includes('via.placeholder.com') || finalImageUrl.includes('placeholder'))) {
        console.log('检测到placeholder图片，基于选中的反派故事重新生成图片');
        
        // 如果用户确认了选择，基于选中的反派故事重新生成图片
        if (room.villain.selectedVillain && room.villain.selectedVillain.story) {
          try {
            console.log('基于选中的反派故事重新生成图片:', room.villain.selectedVillain.story);
            
            // 构建更精确的图像生成提示词
            const imagePrompt = `${room.villain.selectedVillain.story} - villain character, sinister, menacing, dark style, high quality, detailed`;
            
            // 调用AI图像生成服务
            const AIService = require('./ai-service.js');
            const { AI_CONFIG } = require('./ai-config.js');
            const aiService = new AIService();
            
            // 配置AI服务
            aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);
            
            finalImageUrl = await aiService.generateImage(imagePrompt, 'villain', '1:1');
            
            console.log('基于选中反派故事生成的新图片URL:', finalImageUrl);
          } catch (error) {
            console.error('重新生成反派图片失败:', error);
            // 如果生成失败，设置为null，避免保存错误的placeholder URL
            finalImageUrl = null;
          }
        } else {
          console.log('没有选中的反派故事，无法重新生成图片');
          finalImageUrl = null;
        }
      }
      
      // 保存图片到本地文件系统（只有当finalImageUrl有效时）
      let savedImagePath = null;
      if (finalImageUrl && (finalImageUrl.startsWith('http') || finalImageUrl.startsWith('data:'))) {
        try {
          savedImagePath = await saveImageToFile(finalImageUrl, currentRoom, 'villain', null, `confirmed_${Date.now()}.png`);
          console.log('反派图片已保存到本地:', savedImagePath);
        } catch (error) {
          console.error('保存反派图片失败:', error);
          savedImagePath = null; // 保存失败时设置为null
        }
      }
      
      room.villain.image = savedImagePath;
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log(`玩家${currentPlayer}确认了反派图片，已保存到本地数据库，广播给房间${currentRoom}内的其他玩家`);
      
      // 广播给房间内所有其他用户
      socket.to(currentRoom).emit('villain-image-confirmed', {
        playerId: currentPlayer,
        confirmedImage: savedImagePath,
        closeAllVillainModals: data.closeAllVillainModals
      });
      
      // 广播房间数据更新，确保所有客户端及时获取最新的反派图片
      io.to(currentRoom).emit('room-data', room);
      
    } catch (error) {
      console.error('反派图片确认事件处理失败:', error);
    }
  });
  
  // 根据AI建议文本生成反派图片（服务端生成并保存）
  socket.on('generate-villain-image-from-suggestion', async (data) => {
    if (!currentRoom) return;

    try {
      const { suggestion } = data || {};
      if (!suggestion || !suggestion.trim()) {
        socket.emit('villain-image-generated', { error: 'Missing AI suggestion text' });
        return;
      }

      // 使用 AI 服务生成图片
      const AIService = require('./ai-service.js');
      const { AI_CONFIG } = require('./ai-config.js');
      const aiService = new AIService();
      aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);

      let imageUrl = null;
      try {
        imageUrl = await aiService.generateImage(suggestion, 'villain', '1:1');
      } catch (genErr) {
        console.error('服务端生成反派图片失败:', genErr);
        socket.emit('villain-image-generated', { error: 'Image generation failed, please retry' });
        return;
      }

      // 保存到本地
      let savedImagePath = null;
      try {
        savedImagePath = await saveImageToFile(imageUrl, currentRoom, 'villain', null, `generated_${Date.now()}.png`);
      } catch (saveErr) {
        console.error('保存生成的反派图片失败:', saveErr);
      }

      // 更新房间数据
      const room = await getOrCreateRoom(currentRoom);
      if (!room.villain) {
        room.villain = {
          stories: { '1': '', '2': '', '3': '' },
          completed: { '1': false, '2': false, '3': false },
          image: null,
          generatedImage: null
        };
      }
      if (savedImagePath) {
        room.villain.generatedImage = savedImagePath;
        // 将最终生成的图片也作为当前使用的图片，便于前端直接显示
        room.villain.image = savedImagePath;
      }
      room.updatedAt = new Date().toISOString();
      await saveRoomToFile(currentRoom, room);

      // 回发给请求方用于预览确认
      socket.emit('villain-image-generated', {
        imageUrl: savedImagePath || imageUrl
      });

      // 广播房间数据更新，其他客户端也能看到最新图片
      io.to(currentRoom).emit('villain-updated', {
        villainData: room.villain,
        updatedBy: currentPlayer
      });
      io.to(currentRoom).emit('room-data', room);

    } catch (error) {
      console.error('生成反派图片(基于建议)失败:', error);
      socket.emit('villain-image-generated', { error: 'Generation failed, please retry later' });
    }
  });
  
  // 关闭所有反派模态框
  socket.on('close-all-villain-modals', (data) => {
    if (!currentRoom) return;
    
    console.log(`玩家${currentPlayer}请求关闭所有反派模态框`);
    
    // 广播给房间内所有其他用户
    socket.to(currentRoom).emit('close-all-villain-modals', {
      requestedBy: currentPlayer
    });
  });

  // 武器数据更新
  socket.on('weapon-update', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到武器更新请求:', JSON.stringify(data, null, 2));
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 确保weapon对象存在
      if (!room.weapon) {
        room.weapon = {
          stories: { '1': '', '2': '', '3': '' },
          completed: { '1': false, '2': false, '3': false },
          image: null,
          generatedImage: null,
          suggestions: []
        };
      }
      
      let targetPlayerId = currentPlayer;
      let storyContent = '';
      
      // 处理新格式的数据（直接包含playerId和story）
      if (data.playerId !== undefined && data.story !== undefined) {
        targetPlayerId = data.playerId;
        storyContent = data.story;
      }
      // 处理旧格式的数据（包含weaponData对象）
      else if (data.weaponData && data.weaponData.playerId !== undefined && data.weaponData.story !== undefined) {
        targetPlayerId = data.weaponData.playerId;
        storyContent = data.weaponData.story;
      }
      // 处理直接的story字段
      else if (data.story !== undefined) {
        storyContent = data.story;
      }
      
      // 更新指定玩家的武器故事
      if (storyContent !== undefined) {
        if (!room.weapon.stories) room.weapon.stories = {};
        room.weapon.stories[String(targetPlayerId)] = storyContent;
      }
      
      // 保存武器上传的图片
      if (data.image !== undefined) {
        const savedImagePath = await saveImageToFile(data.image, currentRoom, 'weapon', null, `uploaded_${Date.now()}.png`, true);
        room.weapon.image = savedImagePath;
      }
      
      // 保存武器生成的图片
      if (data.generatedImage !== undefined) {
        const savedImagePath = await saveImageToFile(data.generatedImage, currentRoom, 'weapon', null, `generated_${Date.now()}.png`);
        room.weapon.generatedImage = savedImagePath;
      }
      
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播武器更新到房间:', currentRoom, '目标玩家:', targetPlayerId, '故事内容:', storyContent);
      
      // 广播给房间内所有用户（包括发送者）
      io.to(currentRoom).emit('weapon-updated', {
        story: storyContent,
        playerId: targetPlayerId,
        weaponData: room.weapon,
        updatedBy: currentPlayer
      });
      
    } catch (error) {
      console.error('武器数据更新失败:', error);
    }
  });

  // 武器完成状态更新
  socket.on('weapon-completion', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到武器完成状态更新:', JSON.stringify(data, null, 2));
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 确保weapon对象存在
      if (!room.weapon) {
        room.weapon = {
          stories: { '1': '', '2': '', '3': '' },
          completed: { '1': false, '2': false, '3': false },
          image: null,
          generatedImage: null,
          suggestions: []
        };
      }
      
      // 更新完成状态
      if (data.completed !== undefined) {
        if (!room.weapon.completed) room.weapon.completed = {};
        room.weapon.completed[String(currentPlayer)] = data.completed;
        
        // 同时更新故事内容
        if (data.story) {
          if (!room.weapon.stories) room.weapon.stories = {};
          room.weapon.stories[String(currentPlayer)] = data.story;
        }
      }
      
      // 检查是否所有玩家都完成了
      const completedPlayers = room.weapon.completed ? Object.keys(room.weapon.completed).filter(playerId => room.weapon.completed[playerId]) : [];
      const allPlayersCompleted = completedPlayers.length >= 3;
      
      console.log('武器完成状态检查:', {
        completedData: room.weapon.completed,
        completedPlayers: completedPlayers,
        completedCount: completedPlayers.length,
        allPlayersCompleted: allPlayersCompleted
      });
      
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播武器完成状态到房间:', currentRoom, '所有玩家完成:', allPlayersCompleted);
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('weapon-completion-updated', {
        playerId: currentPlayer,
        completed: data.completed,
        allPlayersCompleted: allPlayersCompleted,
        completedPlayers: completedPlayers
      });
      
      // 同时发送weapon-updated事件来同步故事内容
      if (data.story) {
        io.to(currentRoom).emit('weapon-updated', {
          story: data.story,
          playerId: currentPlayer,
          weaponData: room.weapon,
          updatedBy: currentPlayer
        });
      }
      
    } catch (error) {
      console.error('武器完成状态更新失败:', error);
    }
  });

  // 生成武器建议和图片
  socket.on('generate-weapon-suggestion', async (data) => {
    if (!currentRoom) return;
    
    console.log('收到生成武器建议请求:', JSON.stringify(data, null, 2));
    
    try {
      const { stories } = data;
      
      if (!stories || stories.length === 0) {
        socket.emit('weapon-suggestion-generated', {
          error: 'No weapon stories found'
        });
        return;
      }
      
      // 生成AI建议
      const allStories = stories.map(s => `Player ${s.playerId}: ${s.story}`).join('\n\n');
      const aiSuggestion = `Based on all players' weapon stories, AI suggests selecting the most creative and practical weapon for image generation. These weapons all showcase unique design concepts and combat characteristics.`;
      
      // 随机选择一个玩家的故事
      const selectedWeapon = stories[Math.floor(Math.random() * stories.length)];
      
      // 调用AI服务生成图像
      let generatedImageUrl;
      try {
        // 构建图像生成提示词
        const imagePrompt = `${selectedWeapon.story} - weapon, exquisite design, fantasy style, high quality`;
        
        // 调用真正的AI图像生成服务
        const AIService = require('./ai-service.js');
        const { AI_CONFIG } = require('./ai-config.js');
        const aiService = new AIService();
        
        // 配置AI服务
        aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);
        
        generatedImageUrl = await aiService.generateImage(imagePrompt, 'weapon', '1:1');
        
        console.log('生成的武器图片URL:', generatedImageUrl);
        
        // 检查是否是placeholder图片，如果是则设置为null
        if (generatedImageUrl && (generatedImageUrl.includes('via.placeholder.com') || generatedImageUrl.includes('placeholder'))) {
          console.log('检测到placeholder图片，设置为null避免404错误');
          generatedImageUrl = null;
        }
      } catch (error) {
        console.error('图像生成失败:', error);
        generatedImageUrl = null; // 生成失败时设置为null
      }
      
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间数据
      if (!room.weapon) {
        room.weapon = {
          stories: {},
          completed: {},
          image: null,
          generatedImage: null,
          suggestions: []
        };
      }
      
      room.weapon.aiSuggestion = aiSuggestion;
      room.weapon.selectedWeapon = selectedWeapon;
      room.weapon.generatedImage = generatedImageUrl;
      
      console.log('准备自动保存武器生成图片:', generatedImageUrl ? generatedImageUrl.substring(0, 100) + '...' : 'null');
      
      // 自动保存生成的图片到本地文件系统
      let savedImagePath = null;
      if (generatedImageUrl && (generatedImageUrl.startsWith('http') || generatedImageUrl.startsWith('data:'))) {
        console.log('开始执行武器图片自动保存逻辑');
        try {
          savedImagePath = await saveImageToFile(generatedImageUrl, currentRoom, 'weapon', null, `generated_${Date.now()}.png`);
          console.log('武器生成图片已自动保存到本地:', savedImagePath);
          room.weapon.image = savedImagePath; // 同时更新image字段
        } catch (error) {
          console.error('自动保存武器生成图片失败:', error);
        }
      } else {
        console.log('跳过武器图片自动保存，原因: 图片生成失败或无效的图片URL');
      }
      
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log('广播武器AI建议到房间:', currentRoom);
      
      // 广播给房间内所有用户
      io.to(currentRoom).emit('weapon-suggestion-generated', {
        aiSuggestion: aiSuggestion,
        selectedWeapon: selectedWeapon,
        generatedImageUrl: savedImagePath || generatedImageUrl // 优先使用本地保存的路径
      });
      
      // 广播房间数据更新，确保所有客户端及时获取最新的武器数据
      io.to(currentRoom).emit('room-data', room);
      
    } catch (error) {
      console.error('生成武器建议失败:', error);
      socket.emit('weapon-suggestion-generated', {
        error: 'Generation failed, please retry'
      });
    }
  });

  // 武器图片确认事件
  socket.on('weapon-image-confirmed', async (data) => {
    if (!currentRoom) return;
    
    try {
      const room = await getOrCreateRoom(currentRoom);
      
      // 更新房间的武器图片
      if (!room.weapon) {
        room.weapon = {};
      }
      
      let finalImageUrl = data.confirmedImage;
      
      // 检查是否是真正的placeholder图片，如果是则重新生成
      if (finalImageUrl && finalImageUrl.includes('via.placeholder.com')) {
        console.log('检测到placeholder图片，基于选中的武器故事重新生成图片');
        
        // 如果用户确认了选择，基于选中的武器故事重新生成图片
        if (room.weapon.selectedWeapon && room.weapon.selectedWeapon.story) {
          try {
            console.log('基于选中的武器故事重新生成图片:', room.weapon.selectedWeapon.story);
            
            // 构建更精确的图像生成提示词
            const imagePrompt = `${room.weapon.selectedWeapon.story} - weapon, exquisite design, fantasy style, high quality, detailed`;
            
            // 调用AI图像生成服务
            const AIService = require('./ai-service.js');
            const { AI_CONFIG } = require('./ai-config.js');
            const aiService = new AIService();
            
            // 配置AI服务
            aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY);
            
            finalImageUrl = await aiService.generateImage(imagePrompt, 'weapon', '1:1');
            
            console.log('基于选中武器故事生成的新图片URL:', finalImageUrl);
          } catch (error) {
            console.error('重新生成武器图片失败:', error);
            // 如果生成失败，设置为null，避免保存错误的placeholder URL
            finalImageUrl = null;
          }
        } else {
          console.log('没有选中的武器故事，无法重新生成图片');
          finalImageUrl = null;
        }
      }
      
      // 保存图片到本地文件系统（只有当finalImageUrl有效时）
      let savedImagePath = null;
      if (finalImageUrl && (finalImageUrl.startsWith('http') || finalImageUrl.startsWith('data:'))) {
        try {
          savedImagePath = await saveImageToFile(finalImageUrl, currentRoom, 'weapon', null, `confirmed_${Date.now()}.png`);
          console.log('武器图片已保存到本地:', savedImagePath);
        } catch (error) {
          console.error('保存武器图片失败:', error);
          savedImagePath = null; // 保存失败时设置为null
        }
      }
      
      room.weapon.image = savedImagePath;
      room.updatedAt = new Date().toISOString();
      
      await saveRoomToFile(currentRoom, room);
      
      console.log(`玩家${currentPlayer}确认了武器图片，已保存到本地数据库，广播给房间${currentRoom}内的其他玩家`);
      
      // 广播给房间内所有其他用户
      socket.to(currentRoom).emit('weapon-image-confirmed', {
        playerId: currentPlayer,
        confirmedImage: savedImagePath,
        closeAllWeaponModals: data.closeAllWeaponModals
      });
      
      // 广播房间数据更新，确保所有客户端及时获取最新的武器图片
      io.to(currentRoom).emit('room-data', room);
      
    } catch (error) {
      console.error('武器图片确认事件处理失败:', error);
    }
  });

  // 关闭所有武器模态框
  socket.on('close-all-weapon-modals', (data) => {
    if (!currentRoom) return;
    
    console.log(`玩家${currentPlayer}请求关闭所有武器模态框`);
    
    // 广播给房间内所有其他用户
    socket.to(currentRoom).emit('close-all-weapon-modals', {
      requestedBy: currentPlayer
    });
  });

  // 断开连接处理
  socket.on('disconnect', async () => {
    console.log('用户断开连接:', socket.id);
    
    if (currentRoom && currentPlayer) {
      try {
        const room = await getOrCreateRoom(currentRoom);
        
        if (room.players[currentPlayer]) {
          room.players[currentPlayer].online = false;
          room.players[currentPlayer].leftAt = new Date().toISOString();
          room.updatedAt = new Date().toISOString();
          
          await saveRoomToFile(currentRoom, room);
          
          // 通知房间内其他用户
          socket.to(currentRoom).emit('player-left', {
            playerId: currentPlayer
          });
          
          // 更新在线玩家列表
          const onlinePlayers = Object.values(room.players).filter(p => p.online);
          io.to(currentRoom).emit('players-update', onlinePlayers);
        }
        
        // 清除光标信息
        const cursorKey = `${currentRoom}_${currentPlayer}`;
        userCursors.delete(cursorKey);
        
      } catch (error) {
        console.error('处理断开连接失败:', error);
      }
    }
  });
});

// REST API 路由

// 获取房间信息
app.get('/api/rooms/:roomId', async (req, res) => {
  try {
    const { roomId } = req.params;
    const room = await getOrCreateRoom(roomId);
    res.json(room);
  } catch (error) {
    console.error('获取房间信息失败:', error);
    res.status(500).json({ error: 'Failed to get room info' });
  }
});

// 获取所有房间列表
app.get('/api/rooms', async (req, res) => {
  try {
    await ensureDataDir();
    const files = await fs.readdir(DATA_DIR);
    const roomFiles = files.filter(file => file.startsWith('room_') && file.endsWith('.json'));
    
    const roomList = [];
    for (const file of roomFiles) {
      try {
        const filePath = path.join(DATA_DIR, file);
        const data = await fs.readFile(filePath, 'utf8');
        const room = JSON.parse(data);
        
        // 只返回基本信息
        roomList.push({
          id: room.id,
          playerCount: Object.keys(room.players).length,
          onlineCount: Object.values(room.players).filter(p => p.online).length,
          createdAt: room.createdAt,
          updatedAt: room.updatedAt
        });
      } catch (error) {
        console.error(`读取房间文件 ${file} 失败:`, error);
      }
    }
    
    res.json(roomList);
  } catch (error) {
    console.error('获取房间列表失败:', error);
    res.status(500).json({ error: 'Failed to get room list' });
  }
});

// 删除房间
app.delete('/api/rooms/:roomId', async (req, res) => {
  try {
    const { roomId } = req.params;
    
    // 从内存中删除
    rooms.delete(roomId);
    
    // 从文件系统中删除
    const filePath = path.join(DATA_DIR, `room_${roomId}.json`);
    try {
      await fs.unlink(filePath);
    } catch (error) {
      // 文件可能不存在，忽略错误
    }
    
    // 通知房间内所有用户房间已被删除
    io.to(roomId).emit('room-deleted');
    
    res.json({ message: 'Room deleted successfully' });
  } catch (error) {
    console.error('删除房间失败:', error);
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    rooms: rooms.size,
    connections: io.engine.clientsCount
  });
});

// 启动服务器
const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0'; // 绑定到所有网络接口

server.listen(PORT, HOST, async () => {
  console.log(`服务器运行在端口 ${PORT}`);
  console.log(`服务器绑定到: ${HOST}:${PORT}`);
  console.log(`局域网访问地址: http://[您的IP地址]:${PORT}`);
  console.log(`WebSocket 服务已启动`);
  console.log(`数据存储目录: ${DATA_DIR}`);
  
  // 确保图片目录存在
  await ensureImagesDir();
  console.log(`图片存储目录: ${IMAGES_DIR}`);
  
  // 获取本机IP地址
  const networkInterfaces = os.networkInterfaces();
  const ips = [];
  
  for (const interfaceName in networkInterfaces) {
    const interfaces = networkInterfaces[interfaceName];
    for (const iface of interfaces) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  
  if (ips.length > 0) {
    console.log('\n=== 局域网访问地址 ===');
    ips.forEach(ip => {
      console.log(`http://${ip}:${PORT}`);
    });
    console.log('=====================\n');
  }
});

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('收到 SIGTERM 信号，正在关闭服务器...');
  server.close(() => {
    console.log('服务器已关闭');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('收到 SIGINT 信号，正在关闭服务器...');
  server.close(() => {
    console.log('服务器已关闭');
    process.exit(0);
  });
});

// 进程级错误兜底，防止未捕获异常导致服务器退出
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
process.on('unhandledRejection', (reason, p) => {
  console.error('[unhandledRejection]', reason);
});
