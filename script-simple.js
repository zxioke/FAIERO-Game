// 简化的协作故事创作游戏客户端
class CollaborativeGame {
    constructor() {
        this.socket = null;
        this.currentPlayer = null;
        this.currentRoom = null;
        this.isConnected = false;
        this.connectionTimeout = null;
        this.maxRetries = 3;
        this.retryCount = 0;
        
        this.init();
    }
    
    // 广播关闭所有反派模态框
    broadcastCloseAllVillainModals() {
        if (this.socket && this.isConnected) {
            this.socket.emit('close-all-villain-modals', {
                requestedBy: this.currentPlayer
            });
        }
    }

    init() {
        console.log('Initializing game client...');
        this.setupEventListeners();
        this.setupAIImageGeneration();
        this.setupFileUpload();
        this.showConnectionStatus('Disconnected', 'disconnected');
    }

    setupEventListeners() {
        // Enter room button
        const enterRoomBtn = document.getElementById('enterRoom');
        if (enterRoomBtn) {
            enterRoomBtn.addEventListener('click', () => this.enterRoom());
        }

        // Quit room button
        const quitRoomBtn = document.querySelector('.btn-quit');
        if (quitRoomBtn) {
            quitRoomBtn.addEventListener('click', () => this.quitRoom());
        }

        // Game button events
        this.setupGameButtons();
    }

    setupGameButtons() {
        // Hero buttons
        for (let i = 1; i <= 3; i++) {
            const heroBtn = document.getElementById(`hero${i}`);
            if (heroBtn) {
                heroBtn.addEventListener('click', () => this.openHeroModal(i));
            }
        }

        // Villain button
        const villainBtn = document.getElementById('villain');
        if (villainBtn) {
            villainBtn.addEventListener('click', () => this.openVillainModal());
        }

        // 武器按钮
        const weaponBtn = document.getElementById('weapon');
        if (weaponBtn) {
            weaponBtn.addEventListener('click', () => this.openWeaponModal());
        }

        // 共享文本区域
        const sharedText = document.getElementById('sharedText');
        if (sharedText) {
            sharedText.addEventListener('input', (e) => {
                if (this.socket && this.isConnected) {
                    this.socket.emit('text-change', {
                        text: e.target.value,
                        cursorPosition: e.target.selectionStart
                    });
                }
            });
        }

        // 设置英雄故事编辑事件监听器
        this.setupHeroStoryListeners();
        
        // 设置反派故事编辑事件监听器
        this.setupVillainStoryListeners();
        
        // 设置武器故事编辑事件监听器
        this.setupWeaponStoryListeners();
        
        // 设置故事建议功能
        this.setupStorySuggestionListeners();
    }

    quitRoom() {
        if (this.socket && this.isConnected) {
            this.socket.disconnect();
        }
        this.showPage('roomSelection');
        this.showConnectionStatus('Disconnected', 'disconnected');
    }

    async enterRoom() {
        const characterSelect = document.getElementById('characterSelect');
        const roomNumber = document.getElementById('roomNumber');
        
        if (!characterSelect || !roomNumber) {
            this.showError('Page elements not found');
            return;
        }

        const character = characterSelect.value;
        const room = roomNumber.value.trim();

        if (!room) {
            this.showError('Please enter room number');
            return;
        }

        this.currentPlayer = character;
        this.currentRoom = room;

        console.log(`尝试以玩家${character}进入房间${room}`);
        this.showConnectionStatus(this.translate('statusConnecting', 'Connecting...'), 'connecting');

        try {
            await this.connectToServer();
        } catch (error) {
            console.error('连接失败:', error);
            const message = this.translate('errorConnectionFailed', 'Connection failed: {message}', { message: error.message || '' });
            this.showError(message);
            this.showConnectionStatus(this.translate('statusError', 'Connection failed'), 'error');
        }
    }

    connectToServer() {
        return new Promise((resolve, reject) => {
            // 清除之前的连接
            if (this.socket) {
                this.socket.disconnect();
            }

            // 设置连接超时
            this.connectionTimeout = setTimeout(() => {
                reject(new Error(this.translate('errorConnectionTimeout', 'Connection timed out')));
            }, 10000); // 10秒超时

            try {
                // 创建Socket连接 - 支持局域网访问
                const serverUrl = window.location.protocol + '//' + window.location.hostname + ':3001';
                console.log('连接到服务器:', serverUrl);
                
                this.socket = io(serverUrl, {
                    timeout: 10000,
                    transports: ['websocket', 'polling'],
                    upgrade: true,
                    rememberUpgrade: true
                });

                // 连接成功
                this.socket.on('connect', () => {
                    console.log('Socket连接成功');
                    clearTimeout(this.connectionTimeout);
                    this.isConnected = true;
                    this.retryCount = 0;
                    
                    // 加入房间
                    this.socket.emit('join-room', {
                        roomId: this.currentRoom,
                        playerId: this.getCurrentPlayerId(),
                        playerName: this.translate('playerNameTemplate', 'Player {id}', { id: this.getCurrentPlayerId() })
                    });
                    
                    this.showConnectionStatus(this.translate('statusConnected', 'Connected'), 'connected');
                    resolve();
                });

                // 加入房间成功 - 监听服务器发送的room-data事件
                this.socket.on('room-data', (data) => {
                    console.log('成功加入房间，收到房间数据:', data);
                    this.roomData = data; // 保存房间数据
                    this.currentRoom = data.id; // 确保房间ID正确设置
                    this.switchToMainPage();
                    this.updatePlayerInfo();
                    this.updateRoomDisplay(data); // 更新房间显示
                });

                // 连接错误
                this.socket.on('connect_error', (error) => {
                    console.error('连接错误:', error);
                    clearTimeout(this.connectionTimeout);
                    this.isConnected = false;
                    
                    if (this.retryCount < this.maxRetries) {
                        this.retryCount++;
                        console.log(`重试连接 (${this.retryCount}/${this.maxRetries})`);
                        setTimeout(() => {
                            this.connectToServer().then(resolve).catch(reject);
                        }, 2000 * this.retryCount);
                    } else {
                        reject(new Error(this.translate('errorConnectionRetriesExceeded', 'Connection failed after maximum retries')));
                    }
                });

                // 断开连接
                this.socket.on('disconnect', (reason) => {
                    console.log('连接断开:', reason);
                    this.isConnected = false;
                    this.showConnectionStatus('Disconnected', 'disconnected');
                    
                    // 自动重连
                    if (reason !== 'io client disconnect') {
                        setTimeout(() => {
                            this.connectToServer();
                        }, 3000);
                    }
                });

                // 接收共享文本更新
                this.socket.on('text-updated', (data) => {
                    const sharedText = document.getElementById('sharedText');
                    if (sharedText && data.text !== sharedText.value) {
                        sharedText.value = data.text;
                    }
                });

                // 接收玩家列表更新
                this.socket.on('players-update', (players) => {
                    console.log('玩家列表更新:', players);
                    this.updateOnlinePlayers(players);
                });

                // 监听玩家加入事件
                this.socket.on('player-joined', (data) => {
                    console.log('新玩家加入:', data);
                });

                // 监听玩家离开事件
                this.socket.on('player-left', (data) => {
                    console.log('玩家离开:', data);
                });

                // 监听英雄数据更新
                this.socket.on('hero-updated', (data) => {
                    console.log('英雄数据更新:', data);
                    this.handleHeroUpdate(data);
                });

                // 监听反派数据更新
                this.socket.on('villain-updated', (data) => {
                    console.log('反派数据更新:', data);
                    this.handleVillainUpdate(data);
                });

                // 监听武器数据更新
        this.socket.on('weapon-updated', (data) => {
            console.log('武器数据更新:', data);
            this.handleWeaponUpdate(data);
        });

        // 监听武器图片确认
        this.socket.on('weapon-image-confirmed', (data) => {
            console.log('武器图片确认:', data);
            this.handleWeaponImageConfirmed(data);
        });

        // 监听关闭所有武器模态框
        this.socket.on('close-all-weapon-modals', (data) => {
            console.log('收到关闭所有武器模态框的请求:', data);
            this.closeWeaponModal();
        });

        // 监听武器完成状态更新
        this.socket.on('weapon-completion-updated', (data) => {
            console.log('武器完成状态更新:', data);
            this.handleWeaponCompletion(data);
        });

        // 监听武器AI建议生成
        this.socket.on('weapon-suggestion-generated', (data) => {
            console.log('武器AI建议生成:', data);
            this.handleWeaponSuggestionGenerated(data);
        });

                // 监听AI建议生成
                this.socket.on('ai-suggestion-generated', (data) => {
                    console.log('AI建议生成:', data);
                    this.handleAISuggestionGenerated(data);
                });

                // 监听反派图片确认
                this.socket.on('villain-image-confirmed', (data) => {
                    console.log('反派图片确认:', data);
                    this.handleVillainImageConfirmed(data);
                });
                
                // 监听关闭所有反派模态框
                this.socket.on('close-all-villain-modals', (data) => {
                    console.log('收到关闭所有反派模态框的请求:', data);
                    this.closeVillainModal();
                });

                // 监听反派完成状态更新
                this.socket.on('villain-completion-updated', (data) => {
                    console.log('反派完成状态更新:', data);
                    this.handleVillainCompletion(data);
                });

                // 监听反派AI建议生成
                this.socket.on('villain-suggestion-generated', (data) => {
                    console.log('反派AI建议生成:', data);
                    this.handleVillainSuggestionGenerated(data);
                });

                // 监听反派AI建议生成（仅建议）
                this.socket.on('villain-ai-suggestion-generated', (data) => {
                    console.log('反派AI建议生成（仅建议）:', data);
                    this.handleVillainAiSuggestionGenerated(data);
                });

                // 监听武器AI建议生成（仅建议）
                this.socket.on('weapon-ai-suggestion-generated', (data) => {
                    console.log('武器AI建议生成（仅建议）:', data);
                    this.handleWeaponAiSuggestionGenerated(data);
                });

                // 新增：监听服务端生成反派图片结果
                this.socket.on('villain-image-generated', (data) => {
                    console.log('服务端生成反派图片结果:', data);
                    const generateBtn = document.getElementById('generateVillainImage');
                    if (generateBtn) {
                        generateBtn.disabled = false;
                        this.setTranslatedText(generateBtn, 'generateFromSuggestionButton', 'Create Image from Suggestion');
                    }
                    const { error, imageUrl } = data || {};
                    if (error) {
                        alert(error);
                        return;
                    }
                    if (imageUrl) {
                        const villainAiImagePreview = document.getElementById('villainAiImagePreview');
                        const villainGeneratedImage = document.getElementById('villainGeneratedImage');
                        if (villainAiImagePreview) {
                            const altText = this.translate('villainGeneratedImageAlt', 'Generated villain image');
                            villainAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${altText}" style="max-width: 100%; height: auto;">`;
                        }
                        if (villainGeneratedImage) {
                            villainGeneratedImage.classList.remove('hidden');
                        }
                    }
                });

                // 新增：监听服务端生成武器图片结果
                this.socket.on('weapon-image-generated', (data) => {
                    console.log('服务端生成武器图片结果:', data);
                    const generateBtn = document.getElementById('generateWeaponImageFromSuggestion');
                    if (generateBtn) {
                        generateBtn.disabled = false;
                        this.setTranslatedText(generateBtn, 'generateFromSuggestionButton', 'Create Image from Suggestion');
                    }
                    const { error, imageUrl } = data || {};
                    if (error) {
                        alert(error);
                        return;
                    }
                    if (imageUrl) {
                        const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
                        const weaponGeneratedImage = document.getElementById('weaponGeneratedImage');
                        if (weaponAiImagePreview) {
                            const altText = this.translate('weaponGeneratedImageAlt', 'Generated weapon image');
                            weaponAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${altText}" style="max-width: 100%; height: auto;">`;
                        }
                        if (weaponGeneratedImage) {
                            weaponGeneratedImage.classList.remove('hidden');
                        }
                    }
                });

            } catch (error) {
                clearTimeout(this.connectionTimeout);
                reject(error);
            }
        });
    }

    switchToMainPage() {
        const roomSelection = document.getElementById('roomSelection');
        const mainPage = document.getElementById('mainPage');
        
        if (roomSelection) roomSelection.classList.add('hidden');
        if (mainPage) mainPage.classList.remove('hidden');
    }

    updatePlayerInfo() {
        const currentPlayerSpan = document.getElementById('currentPlayer');
        const currentRoomSpan = document.getElementById('currentRoom');
        
        if (currentPlayerSpan) {
            this.setTranslatedText(currentPlayerSpan, 'playerShortLabel', 'P{number}', { number: this.currentPlayer });
        }
        if (currentRoomSpan) currentRoomSpan.textContent = this.currentRoom;
    }

    updateOnlinePlayers(players) {
        const onlinePlayersList = document.getElementById('onlinePlayersList');
        if (onlinePlayersList) {
            onlinePlayersList.innerHTML = players.map(p => {
                const name = p.name || this.translate('playerNameTemplate', 'Player {id}', { id: p.id });
                return `<span class="player-tag">${name}</span>`;
            }).join('');
        }
    }

    // 更新房间显示数据
    updateRoomDisplay(roomData) {
        console.log('更新房间显示数据:', roomData);
        
        // 更新共享文本
        if (roomData.sharedText !== undefined) {
            const sharedText = document.getElementById('sharedText');
            if (sharedText) {
                sharedText.value = roomData.sharedText;
            }
        }
        
        // 更新英雄数据
        if (roomData.heroes) {
            for (let heroId in roomData.heroes) {
                this.updateHeroDisplay(heroId, roomData.heroes[heroId]);
            }
        }
        
        // 更新反派数据
        if (roomData.villain) {
            this.updateVillainDisplay(roomData.villain);
        }
        
        // 更新武器数据
        if (roomData.weapon) {
            this.updateWeaponDisplay(roomData.weapon);
        }
    }
    
    // 更新英雄显示
    updateHeroDisplay(heroId, heroData) {
        console.log(`更新英雄${heroId}显示:`, heroData);
        
        // 更新英雄故事文本
        const heroStoryElement = document.getElementById(`heroStory${heroId}`);
        if (heroStoryElement && heroData.story !== undefined) {
            heroStoryElement.value = heroData.story;
        }
        
        // 更新英雄创作模态框中的故事（如果当前显示的是这个英雄）
        const heroStoryEditor = document.getElementById('heroStoryEditor');
        if (heroStoryEditor && this.currentHero == heroId && heroData.story !== undefined) {
            heroStoryEditor.value = heroData.story;
        }
        
        // 确定要显示的图片 - 优先显示本地保存的图片
        let imageToDisplay = null;
        let imageSource = '';
        
        // 优先级：本地保存的图片 > 生成的图片
        if (heroData.image) {
            imageToDisplay = heroData.image;
            imageSource = 'uploaded';
        } else if (heroData.generatedImage) {
            imageToDisplay = heroData.generatedImage;
            imageSource = 'generated';
        }
        
        if (imageToDisplay) {
            // 处理图片路径
            let imageSrc = imageToDisplay;
            if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('http') && !imageSrc.startsWith('/images/')) {
                imageSrc = `/images/${imageSrc}`;
            }
            
            console.log(`显示英雄${heroId}图片:`, { imageSource, originalPath: imageToDisplay, finalSrc: imageSrc });
            
            // 更新英雄图片预览
            const heroImageElement = document.getElementById(`heroImage${heroId}`);
            if (heroImageElement) {
                heroImageElement.src = imageSrc;
                heroImageElement.style.display = 'block';
            }
            
            // 更新生成的图片元素（如果存在）
            const generatedImageElement = document.getElementById(`heroGeneratedImage${heroId}`);
            if (generatedImageElement && imageSource === 'generated') {
                generatedImageElement.src = imageSrc;
                generatedImageElement.style.display = 'block';
            }
            
            // 更新英雄按钮的背景图片
            const heroButton = document.getElementById(`hero${heroId}`);
            if (heroButton) {
                heroButton.style.backgroundImage = `url(${imageSrc})`;
                heroButton.style.backgroundSize = 'cover';
                heroButton.style.backgroundPosition = 'center';
                heroButton.style.backgroundRepeat = 'no-repeat';
                console.log(`已更新英雄${heroId}按钮背景图片:`, imageSrc);
            }
        }
    }
    
    // 更新反派显示
    updateVillainDisplay(villainData) {
        console.log('更新反派显示:', villainData);
        
        // 更新各个玩家的反派故事文本
        if (villainData.stories) {
            // 更新当前玩家的反派故事
            const currentPlayerId = this.currentPlayer?.id;
            if (currentPlayerId) {
                const villainStoryElement = document.getElementById('villainStory');
                if (villainStoryElement) {
                    villainStoryElement.value = villainData.stories[currentPlayerId] || '';
                }
            }
            
            // 更新其他玩家的反派故事
            for (let playerId in villainData.stories) {
                const villainStoryElement = document.getElementById(`villainStoryPlayer${playerId}`);
                if (villainStoryElement) {
                    villainStoryElement.value = villainData.stories[playerId] || '';
                }
            }
        }
        
        // 更新完成状态显示
        if (villainData.completed) {
            const currentPlayerId = this.currentPlayer?.id;
            
            // 更新当前玩家的完成状态
            if (currentPlayerId && villainData.completed[currentPlayerId]) {
                const myCompletionStatus = document.getElementById('myVillainCompletionStatus');
                if (myCompletionStatus) {
                    myCompletionStatus.classList.remove('hidden');
                }
            }
            
            // 更新其他玩家的完成状态
            for (let playerId in villainData.completed) {
                const completionStatus = document.getElementById(`player${playerId}VillainCompletionStatus`);
                if (completionStatus && villainData.completed[playerId]) {
                    completionStatus.classList.remove('hidden');
                }
            }
        }
        
        // 确定要显示的图片 - 优先显示本地保存的图片
        let imageToDisplay = null;
        let imageSource = '';
        
        // 优先级：本地保存的图片 > 生成的图片
        if (villainData.image) {
            imageToDisplay = villainData.image;
            imageSource = 'uploaded';
        } else if (villainData.generatedImage) {
            imageToDisplay = villainData.generatedImage;
            imageSource = 'generated';
        }
        
        if (imageToDisplay) {
            // 处理图片路径
            let imageSrc = imageToDisplay;
            if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('http') && !imageSrc.startsWith('/images/')) {
                imageSrc = `/images/${imageSrc}`;
            }
            
            console.log('显示反派图片:', { imageSource, originalPath: imageToDisplay, finalSrc: imageSrc });
            
            // 更新反派图片预览
            const villainImage = document.getElementById('villainImage');
            const villainImagePlaceholder = document.getElementById('villainImagePlaceholder');
            if (villainImage && villainImagePlaceholder) {
                // 检查是否是用户刚上传的图片，如果是则不覆盖显示
                if (villainImage.dataset.userUploaded === 'true' && villainImage.dataset.uploadTime) {
                    const uploadTime = parseInt(villainImage.dataset.uploadTime);
                    const now = Date.now();
                    if (now - uploadTime < 30000) { // 30秒内
                        console.log('检测到用户刚上传的图片，不覆盖显示');
                        return;
                    }
                }
                
                villainImage.src = imageSrc;
                villainImage.style.display = 'block';
                villainImagePlaceholder.style.display = 'none';
                // 清除用户上传标记
                villainImage.dataset.userUploaded = 'false';
                console.log('已更新反派图片显示:', imageSrc);
            }
            
            // 更新反派按钮的背景图片
            const villainButton = document.getElementById('villain');
            const villainButtonImage = document.getElementById('villain-image');
            if (villainButton && villainButtonImage) {
                villainButtonImage.style.backgroundImage = `url(${imageSrc})`;
                villainButtonImage.style.backgroundSize = 'cover';
                villainButtonImage.style.backgroundPosition = 'center';
                villainButtonImage.style.backgroundRepeat = 'no-repeat';
                villainButton.classList.add('has-image');
                console.log('已更新反派按钮背景图片:', imageSrc);
            }
        }
        
        // 更新生成的反派图片
        if (villainData && villainData.generatedImage) {
            const villainAiImagePreview = document.getElementById('villainAiImagePreview');
            if (villainAiImagePreview) {
                let imageUrl = villainData.generatedImage;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                    villainAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${this.translate('villainGeneratedImageAlt', 'Generated villain image')}" style="max-width: 100%; height: auto;">`;
                }
            }
        }
    }
    
    // 更新武器显示
    updateWeaponDisplay(weaponData) {
        console.log('更新武器显示:', weaponData);
        
        // 更新各个玩家的武器故事文本
        if (weaponData.stories) {
            // 更新当前玩家的武器故事
            const currentPlayerId = this.currentPlayer?.id;
            if (currentPlayerId) {
                const weaponStoryElement = document.getElementById('weaponStory');
                if (weaponStoryElement) {
                    weaponStoryElement.value = weaponData.stories[currentPlayerId] || '';
                }
            }

            // 更新其他玩家的武器故事
            for (let playerId in weaponData.stories) {
                const weaponStoryElement = document.getElementById(`weaponStoryPlayer${playerId}`);
                if (weaponStoryElement) {
                    weaponStoryElement.value = weaponData.stories[playerId] || '';
                }
            }
        }

        // 更新完成状态显示
        if (weaponData.completed) {
            const currentPlayerId = this.currentPlayer?.id;
            
            // 更新当前玩家的完成状态
            if (currentPlayerId && weaponData.completed[currentPlayerId]) {
                const myCompletionStatus = document.getElementById('myWeaponCompletionStatus');
                if (myCompletionStatus) {
                    myCompletionStatus.classList.remove('hidden');
                }
            }

            // 更新其他玩家的完成状态
            for (let playerId in weaponData.completed) {
                const completionStatus = document.getElementById(`player${playerId}WeaponCompletionStatus`);
                if (completionStatus && weaponData.completed[playerId]) {
                    completionStatus.classList.remove('hidden');
                }
            }
        }
        
        // 优先显示本地保存的武器图片
        const displayImage = weaponData.image || weaponData.generatedImage;
        
        if (displayImage) {
            const weaponImage = document.getElementById('weaponImage');
            const weaponImagePlaceholder = document.getElementById('weaponImagePlaceholder');
            if (weaponImage && weaponImagePlaceholder) {
                // 检查是否是用户刚上传的图片，如果是则不覆盖显示
                if (weaponImage.dataset.userUploaded === 'true' && weaponImage.dataset.uploadTime) {
                    const uploadTime = parseInt(weaponImage.dataset.uploadTime);
                    const now = Date.now();
                    if (now - uploadTime < 30000) { // 30秒内
                        console.log('检测到用户刚上传的武器图片，不覆盖显示');
                        return;
                    }
                }
                
                let imageUrl = weaponData.image;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                } else {
                    imageUrl = null;
                }
                if (imageUrl) {
                    weaponImage.src = imageUrl;
                    weaponImage.style.display = 'block';
                    weaponImagePlaceholder.style.display = 'none';
                    // 清除用户上传标记
                    weaponImage.dataset.userUploaded = 'false';
                    console.log('已更新武器图片显示:', imageUrl);
                }
            }

            // 更新武器按钮背景
            const weaponButton = document.getElementById('weapon');
            if (weaponButton) {
                let imageSrc = displayImage;
                if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('http') && !imageSrc.startsWith('/images/')) {
                    imageSrc = `/images/${imageSrc}`;
                }
                weaponButton.style.backgroundImage = `url(${imageSrc})`;
                weaponButton.style.backgroundSize = 'cover';
                weaponButton.style.backgroundPosition = 'center';
                weaponButton.style.backgroundRepeat = 'no-repeat';
            }
        }
        
        // 更新生成的武器图片预览
        if (weaponData.generatedImage) {
            const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
            if (weaponAiImagePreview) {
                let imageSrc = weaponData.generatedImage;
                if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('http') && !imageSrc.startsWith('/images/')) {
                    imageSrc = `/images/${imageSrc}`;
                }
                weaponAiImagePreview.innerHTML = `<img src="${imageSrc}" alt="${this.translate('weaponGeneratedImageAlt', 'Generated weapon image')}" style="max-width: 100%; height: auto;">`;
            }
        }
    }

    showConnectionStatus(message, status) {
        // 隐藏连接状态显示 - 直接返回，不显示任何状态
        return;
        
        // 以下代码已被注释，用于隐藏连接状态显示
        /*
        // 创建状态显示元素（如果不存在）
        let statusElement = document.getElementById('connectionStatus');
        if (!statusElement) {
            statusElement = document.createElement('div');
            statusElement.id = 'connectionStatus';
            statusElement.style.cssText = `
                position: fixed;
                top: 10px;
                right: 10px;
                padding: 8px 16px;
                border-radius: 4px;
                color: white;
                font-size: 14px;
                z-index: 1000;
            `;
            document.body.appendChild(statusElement);
        }

        statusElement.textContent = message;
        
        // 设置状态颜色
        switch (status) {
            case 'connected':
                statusElement.style.backgroundColor = '#28a745';
                break;
            case 'connecting':
                statusElement.style.backgroundColor = '#ffc107';
                statusElement.style.color = '#000';
                break;
            case 'disconnected':
                statusElement.style.backgroundColor = '#6c757d';
                break;
            case 'error':
                statusElement.style.backgroundColor = '#dc3545';
                break;
        }
        */
    }

    showError(messageKey) {
        const message = typeof messageKey === 'string' && messageKey.includes(' ')
            ? messageKey
            : this.translate(messageKey, messageKey);
        alert(this.translate('errorPrefix', 'Error: ') + message);
        console.error('游戏错误:', message);
    }

    translate(key, fallback, replacements = {}) {
        let template = fallback ?? key;
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            template = window.i18n.t(key, fallback ?? key);
        }
        if (template && typeof template.replace === 'function') {
            template = template.replace(/\{(\w+)\}/g, (_, name) => (
                Object.prototype.hasOwnProperty.call(replacements, name)
                    ? replacements[name]
                    : `{${name}}`
            ));
        }
        return template;
    }

    setTranslatedText(element, key, fallback, replacements = {}) {
        if (!element) return;
        if (key) {
            element.setAttribute('data-i18n', key);
        }
        element.textContent = this.translate(key, fallback, replacements);
    }

    // 英雄模态框相关方法
    openHeroModal(heroNumber) {
        const canEdit = this.canEditHero(heroNumber);
        
        const modal = document.getElementById(`heroModal${heroNumber}`);
        if (modal) {
            modal.classList.remove('hidden');
            
            // 设置查看模式或编辑模式
            this.setHeroModalMode(heroNumber, canEdit);
            
            // 只有可编辑时才设置事件监听器
            if (canEdit) {
                setTimeout(() => {
                    this.setupHeroStoryListeners();
                }, 100);
            }
        } else {
            // 使用通用英雄创作模态框
            this.openHeroCreationModal(heroNumber, canEdit);
        }
    }

    openHeroCreationModal(heroNumber = 1, canEdit = true) {
        const modal = document.getElementById('heroCreationModal');
        if (modal) {
            modal.classList.remove('hidden');
            this.switchHero(heroNumber);
            this.setHeroCreationModalMode(canEdit);
        }
    }

    switchHero(heroNumber) {
        // 更新英雄标签页
        document.querySelectorAll('.hero-tab').forEach(tab => {
            tab.classList.remove('active');
        });
        
        const activeTab = document.querySelector(`[data-hero="${heroNumber}"]`);
        if (activeTab) {
            activeTab.classList.add('active');
        }

        // 更新当前英雄信息
        const heroName = document.getElementById('currentHeroName');
        if (heroName) {
            this.setTranslatedText(heroName, 'heroLabelTemplate', 'Hero {number}', { number: heroNumber });
        }
    }

    canEditHero(heroNumber) {
        return this.currentPlayer == heroNumber;
    }

    canEditVillain() {
        // 反派由所有玩家共同编辑，但这里我们可以设置权限逻辑
        // 目前允许所有玩家编辑，如需限制可以修改此逻辑
        return true;
    }

    canEditWeapon() {
        // 武器由所有玩家共同编辑，但这里我们可以设置权限逻辑
        // 目前允许所有玩家编辑，如需限制可以修改此逻辑
        return true;
    }

    // 设置英雄模态框的查看/编辑模式
    setHeroModalMode(heroNumber, canEdit) {
        const modal = document.getElementById(`heroModal${heroNumber}`);
        if (!modal) return;

        // 获取故事文本框
        const storyTextarea = modal.querySelector(`#heroStory${heroNumber}`);
        if (storyTextarea) {
            storyTextarea.readOnly = !canEdit;
            storyTextarea.style.backgroundColor = canEdit ? '' : '#f5f5f5';
            storyTextarea.style.cursor = canEdit ? 'text' : 'default';
        }

        // 获取所有编辑相关的按钮
        const editButtons = modal.querySelectorAll('.btn:not(.close-btn)');
        editButtons.forEach(btn => {
            if (!canEdit) {
                btn.disabled = true;
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
            } else {
                btn.disabled = false;
                btn.style.opacity = '';
                btn.style.cursor = '';
            }
        });

        // 获取文件上传输入框
        const fileInputs = modal.querySelectorAll('input[type="file"]');
        fileInputs.forEach(input => {
            input.disabled = !canEdit;
        });

        // 添加模式提示
        this.addModeIndicator(modal, canEdit, heroNumber);
    }

    // 设置英雄创作模态框的查看/编辑模式
    setHeroCreationModalMode(canEdit) {
        const modal = document.getElementById('heroCreationModal');
        if (!modal) return;

        // 获取故事编辑器
        const storyEditor = modal.querySelector('#heroStoryEditor');
        if (storyEditor) {
            storyEditor.readOnly = !canEdit;
            storyEditor.style.backgroundColor = canEdit ? '' : '#f5f5f5';
            storyEditor.style.cursor = canEdit ? 'text' : 'default';
        }

        // 获取所有编辑相关的按钮
        const editButtons = modal.querySelectorAll('.btn:not(.close-btn)');
        editButtons.forEach(btn => {
            if (!canEdit) {
                btn.disabled = true;
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
            } else {
                btn.disabled = false;
                btn.style.opacity = '';
                btn.style.cursor = '';
            }
        });

        // 获取文件上传输入框
        const fileInputs = modal.querySelectorAll('input[type="file"]');
        fileInputs.forEach(input => {
            input.disabled = !canEdit;
        });

        // 添加模式提示
        this.addModeIndicator(modal, canEdit);
    }

    // 设置反派模态框的查看/编辑模式
    setVillainModalMode(canEdit) {
        const modal = document.getElementById('villainModal');
        if (!modal) return;

        // 获取故事文本框
        const storyTextarea = modal.querySelector('#villainStory');
        if (storyTextarea) {
            storyTextarea.readOnly = !canEdit;
            storyTextarea.style.backgroundColor = canEdit ? '' : '#f5f5f5';
            storyTextarea.style.cursor = canEdit ? 'text' : 'default';
        }

        // 获取所有编辑相关的按钮
        const editButtons = modal.querySelectorAll('.btn:not(.close-btn)');
        editButtons.forEach(btn => {
            if (!canEdit) {
                btn.disabled = true;
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
            } else {
                btn.disabled = false;
                btn.style.opacity = '';
                btn.style.cursor = '';
            }
        });

        // 获取文件上传输入框
        const fileInputs = modal.querySelectorAll('input[type="file"]');
        fileInputs.forEach(input => {
            input.disabled = !canEdit;
        });

        // 添加模式提示
        this.addModeIndicator(modal, canEdit, null, 'villain');
    }

    // 设置武器模态框的查看/编辑模式
    setWeaponModalMode(canEdit) {
        const modal = document.getElementById('weaponModal');
        if (!modal) return;

        // 获取故事文本框
        const storyTextarea = modal.querySelector('#weaponStory');
        if (storyTextarea) {
            storyTextarea.readOnly = !canEdit;
            storyTextarea.style.backgroundColor = canEdit ? '' : '#f5f5f5';
            storyTextarea.style.cursor = canEdit ? 'text' : 'default';
        }

        // 获取所有编辑相关的按钮
        const editButtons = modal.querySelectorAll('.btn:not(.close-btn)');
        editButtons.forEach(btn => {
            if (!canEdit) {
                btn.disabled = true;
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
            } else {
                btn.disabled = false;
                btn.style.opacity = '';
                btn.style.cursor = '';
            }
        });

        // 获取文件上传输入框
        const fileInputs = modal.querySelectorAll('input[type="file"]');
        fileInputs.forEach(input => {
            input.disabled = !canEdit;
        });

        // 添加模式提示
        this.addModeIndicator(modal, canEdit, null, 'weapon');
    }

    // 添加模式指示器
    addModeIndicator(modal, canEdit, heroNumber = null, type = 'hero') {
        // 移除已存在的指示器
        const existingIndicator = modal.querySelector('.mode-indicator');
        if (existingIndicator) {
            existingIndicator.remove();
        }

        // 创建新的指示器
        const indicator = document.createElement('div');
        indicator.className = 'mode-indicator';
        indicator.style.cssText = `
            position: absolute;
            top: 10px;
            right: 50px;
            padding: 5px 10px;
            border-radius: 15px;
            font-size: 12px;
            font-weight: bold;
            z-index: 1001;
        `;

        if (canEdit) {
            this.setTranslatedText(indicator, 'modeEdit', 'Edit Mode');
            indicator.style.backgroundColor = '#28a745';
            indicator.style.color = 'white';
        } else {
            let textKey = 'modeViewOther';
            let fallback = 'View Mode - Other player content';
            let replacements = {};
            if (type === 'hero' && heroNumber) {
                textKey = 'modeViewHero';
                fallback = 'View Mode - Player {player} content';
                replacements = { player: heroNumber };
            } else if (type === 'villain') {
                textKey = 'modeViewVillain';
                fallback = 'View Mode - Villain content';
            } else if (type === 'weapon') {
                textKey = 'modeViewWeapon';
                fallback = 'View Mode - Weapon content';
            }
            this.setTranslatedText(indicator, textKey, fallback, replacements);
            indicator.style.backgroundColor = '#6c757d';
            indicator.style.color = 'white';
        }

        // 添加到模态框头部
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.position = 'relative';
            modalContent.appendChild(indicator);
        }
    }

    openVillainModal() {
        const canEdit = this.canEditVillain();
        const modal = document.getElementById('villainModal');
        if (modal) {
            modal.classList.remove('hidden');
            
            // 设置查看模式或编辑模式
            this.setVillainModalMode(canEdit);
            
            // 只有可编辑时才设置事件监听器
            if (canEdit) {
                setTimeout(() => {
                    this.setupVillainStoryListeners();
                }, 100);
            }
        }
    }

    openWeaponModal() {
        const canEdit = this.canEditWeapon();
        const modal = document.getElementById('weaponModal');
        if (modal) {
            modal.classList.remove('hidden');
            
            // 设置查看模式或编辑模式
            this.setWeaponModalMode(canEdit);
            
            // 只有可编辑时才设置事件监听器
            if (canEdit) {
                setTimeout(() => {
                    this.setupWeaponStoryListeners();
                }, 100);
            }
        }
    }

    // 关闭模态框的方法
    closeHeroCreationModal() {
        const modal = document.getElementById('heroCreationModal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    closeHeroModal(heroNumber) {
        const modal = document.getElementById(`heroModal${heroNumber}`);
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    closeVillainModal() {
        const modal = document.getElementById('villainModal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    closeWeaponModal() {
        const modal = document.getElementById('weaponModal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    // AI图像生成功能
    setupAIImageGeneration() {
        // 主要的生成英雄图像按钮
        const generateHeroImageBtn = document.getElementById('generateHeroImageBtn');
        if (generateHeroImageBtn) {
            generateHeroImageBtn.addEventListener('click', () => this.generateHeroImage());
        }

        // 各个英雄的生成按钮
        for (let i = 1; i <= 3; i++) {
            const generateBtn = document.getElementById(`generateHeroImage${i}`);
            if (generateBtn) {
                generateBtn.addEventListener('click', () => this.generateHeroImageForHero(i));
            }
        }

        // 确认AI图像按钮
        const confirmAiImageBtn = document.getElementById('confirmAiImageBtn');
        if (confirmAiImageBtn) {
            confirmAiImageBtn.addEventListener('click', () => this.confirmAIImage());
        }

        // 重新生成按钮
        const regenerateImageBtn = document.getElementById('regenerateImageBtn');
        if (regenerateImageBtn) {
            regenerateImageBtn.addEventListener('click', () => this.regenerateImage());
        }

        // 各个英雄的确认和重新生成按钮
        for (let i = 1; i <= 3; i++) {
            const confirmBtn = document.getElementById(`confirmAiImage${i}`);
            const regenerateBtn = document.getElementById(`regenerateImage${i}`);
            
            if (confirmBtn) {
                confirmBtn.addEventListener('click', () => this.confirmAIImageForHero(i));
            }
            if (regenerateBtn) {
                regenerateBtn.addEventListener('click', () => this.regenerateImageForHero(i));
            }
        }

        // AI建议生成按钮
        const generateSuggestionBtn = document.getElementById('generateSuggestionAndImage');
        if (generateSuggestionBtn) {
            generateSuggestionBtn.addEventListener('click', () => this.generateAISuggestion('villain'));
        }

        const generateWeaponSuggestionBtn = document.getElementById('generateWeaponSuggestionAndImage');
        if (generateWeaponSuggestionBtn) {
            generateWeaponSuggestionBtn.addEventListener('click', () => this.generateAISuggestion('weapon'));
        }

        // 武器AI建议按钮
        const generateWeaponAiSuggestion = document.getElementById('generateWeaponAiSuggestion');
        if (generateWeaponAiSuggestion) {
            generateWeaponAiSuggestion.addEventListener('click', (e) => {
                console.log('点击武器AI建议按钮');
                e.preventDefault();
                this.generateWeaponAiSuggestion();
            });
        }

        // 根据武器AI建议生成图片按钮
        // 已移除"根据AI建议生成图片"中间按钮

        // 反派图像确认按钮
        const confirmVillainAiImage = document.getElementById('confirmVillainAiImage');
        if (confirmVillainAiImage) {
            confirmVillainAiImage.addEventListener('click', () => this.confirmVillainAIImage());
        }

        // 反派图像重新生成按钮
        const regenerateVillainImage = document.getElementById('regenerateVillainImage');
        if (regenerateVillainImage) {
            regenerateVillainImage.addEventListener('click', () => this.regenerateVillainImage());
        }

        // 武器图像确认按钮
        const confirmWeaponAiImage = document.getElementById('confirmWeaponAiImage');
        if (confirmWeaponAiImage) {
            confirmWeaponAiImage.addEventListener('click', () => this.confirmWeaponAIImage());
        }

        // 武器图像重新生成按钮
        const regenerateWeaponImage = document.getElementById('regenerateWeaponImage');
        if (regenerateWeaponImage) {
            regenerateWeaponImage.addEventListener('click', () => this.regenerateWeaponImage());
        }

        // 完成武器创作按钮
        const completeWeaponCreation = document.getElementById('completeWeaponCreation');
        if (completeWeaponCreation) {
            completeWeaponCreation.addEventListener('click', () => this.completeWeaponCreation());
        }
    }

    async generateHeroImage() {
        const promptInput = document.getElementById('aiPromptInput');

        if (!promptInput) {
            this.showError('errorInputMissing');
            return;
        }

        const prompt = promptInput.value.trim();

        if (!prompt) {
            this.showError('errorHeroPromptRequired');
            return;
        }

        console.log('生成英雄图像:', { prompt });
        
        // 显示生成中状态
        const generateBtn = document.getElementById('generateHeroImageBtn');
        if (generateBtn) {
            this.setTranslatedText(generateBtn, 'heroImageGenerating', '🎨 Generating...');
            generateBtn.disabled = true;
        }

        try {
            // 使用AI服务生成图像
            const imageUrl = await window.aiService.generateImage(prompt, 'hero', '1:1');
            this.showGeneratedImage(imageUrl);
        } catch (error) {
            console.error('图像生成失败:', error);
            const message = this.translate('errorImageGeneration', 'Image generation failed: {message}', { message: error.message || '' });
            this.showError(message);
        } finally {
            if (generateBtn) {
                this.setTranslatedText(generateBtn, 'generateHeroImageButton', '🎨 Generate Hero Image');
                generateBtn.disabled = false;
            }
        }
    }

    async generateHeroImageForHero(heroNumber) {
        console.log(`为英雄${heroNumber}生成图像`);
        
        const generateBtn = document.getElementById(`generateHeroImage${heroNumber}`);
        if (generateBtn) {
            this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');
            generateBtn.disabled = true;
        }

        try {
            // 获取英雄故事作为提示词
            const heroStoryTextarea = document.getElementById(`heroStory${heroNumber}`);
            let heroStory = '';
            
            if (heroStoryTextarea && heroStoryTextarea.value.trim()) {
                heroStory = heroStoryTextarea.value.trim();
            }
            
            // 构建新的prompt格式
            const prompt = this.translate('heroImagePromptTemplate', 'Generate a hero card in the selected style using Hero {number}\'s story: {story}', { number: heroNumber, story: heroStory });

            // 使用AI服务生成图像
            const imageUrl = await window.aiService.generateImage(prompt, 'hero', '1:1');
            this.showGeneratedImageForHero(heroNumber, imageUrl);
        } catch (error) {
            console.error(`英雄${heroNumber}图像生成失败:`, error);
            const message = this.translate('errorHeroImageGeneration', 'Failed to generate image for Hero {number}: {message}', { number: heroNumber, message: error.message || '' });
            this.showError(message);
        } finally {
            if (generateBtn) {
                this.setTranslatedText(generateBtn, 'generateHeroImageButton', '🎨 Generate Hero Image');
                generateBtn.disabled = false;
            }
        }
    }

    showGeneratedImage(imageUrl) {
        const aiGenerationResult = document.getElementById('aiGenerationResult');
        const aiImagePreview = document.getElementById('aiImagePreview');
        
        if (aiGenerationResult && aiImagePreview) {
            const altText = this.translate('heroGeneratedImageAlt', 'Generated hero image');
            aiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${altText}" style="max-width: 100%; height: auto;">`;
            aiGenerationResult.classList.remove('hidden');
        }
    }

    showGeneratedImageForHero(heroNumber, imageUrl) {
        const generatedImageDiv = document.getElementById(`generatedImage${heroNumber}`);
        const aiImagePreview = document.getElementById(`aiImagePreview${heroNumber}`);
        
        if (generatedImageDiv && aiImagePreview) {
            const altText = this.translate('heroGeneratedImageAltWithNumber', 'Generated hero {number} image', { number: heroNumber });
            aiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${altText}" style="max-width: 100%; height: auto;">`;
            generatedImageDiv.classList.remove('hidden');
        }
    }

    confirmAIImage() {
        const aiImagePreview = document.getElementById('aiImagePreview');
        const currentHeroImagePreview = document.getElementById('currentHeroImagePreview');
        
        if (aiImagePreview && currentHeroImagePreview) {
            const img = aiImagePreview.querySelector('img');
            if (img) {
                // 更新预览区域
                currentHeroImagePreview.innerHTML = `<img src="${img.src}" alt="${translateText('heroGeneratedImageAlt', 'Hero image')}" style="max-width: 100%; height: auto;">`;
                
                // 更新对应英雄按钮的背景图像
                if (this.currentPlayer) {
                    const heroButton = document.getElementById(`hero${this.currentPlayer}`);
                    if (heroButton) {
                        heroButton.style.backgroundImage = `url(${img.src})`;
                        heroButton.style.backgroundSize = 'cover';
                        heroButton.style.backgroundPosition = 'center';
                        heroButton.style.backgroundRepeat = 'no-repeat';
                    }
                }
                
                console.log('已确认使用AI生成的图像');
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected && this.currentPlayer) {
                    this.socket.emit('hero-update', {
                        heroId: this.getCurrentPlayerId(),
                        generatedImage: img.src
                    });
                }
                
                // 隐藏生成结果
                const aiGenerationResult = document.getElementById('aiGenerationResult');
                if (aiGenerationResult) {
                    aiGenerationResult.classList.add('hidden');
                }
                
                // 关闭英雄创作模态框
                this.closeHeroCreationModal();
            }
        }
    }

    confirmAIImageForHero(heroNumber) {
        const aiImagePreview = document.getElementById(`aiImagePreview${heroNumber}`);
        
        if (aiImagePreview) {
            const img = aiImagePreview.querySelector('img');
            if (img) {
                console.log(`已确认使用英雄${heroNumber}的AI生成图像:`, img.src);
                
                // 更新英雄按钮的背景图像
                const heroButton = document.getElementById(`hero${heroNumber}`);
                if (heroButton) {
                    heroButton.style.backgroundImage = `url(${img.src})`;
                    heroButton.style.backgroundSize = 'cover';
                    heroButton.style.backgroundPosition = 'center';
                    heroButton.style.backgroundRepeat = 'no-repeat';
                }
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected) {
                    this.socket.emit('hero-update', {
                        heroId: heroNumber,
                        generatedImage: img.src
                    });
                }
                
                // 隐藏生成结果
                const generatedImageDiv = document.getElementById(`generatedImage${heroNumber}`);
                if (generatedImageDiv) {
                    generatedImageDiv.classList.add('hidden');
                }

                // 关闭对应的英雄模态框
                this.closeHeroModal(heroNumber);
            }
        }
    }

    regenerateImage() {
        console.log('重新生成图像');
        this.generateHeroImage();
    }

    regenerateImageForHero(heroNumber) {
        console.log(`重新生成英雄${heroNumber}的图像`);
        this.generateHeroImageForHero(heroNumber);
    }

    // AI文本建议生成功能
    async generateAISuggestion(type = 'villain') {
        console.log(`生成${type}建议`);
        
        let generateBtn;
        
        if (type === 'villain') {
            generateBtn = document.getElementById('generateSuggestionAndImage');
            
            // 收集所有玩家的反派故事作为上下文
            const stories = [];
            for (let i = 1; i <= 3; i++) {
                const storyTextarea = document.getElementById(`villainStoryPlayer${i}`);
                if (storyTextarea && storyTextarea.value.trim()) {
                    stories.push({
                        playerId: i,
                        story: storyTextarea.value.trim()
                    });
                }
            }
            
            if (stories.length === 0) {
                this.showError('errorInsufficientStoryContent');
                return;
            }

            // 显示生成中状态
            if (generateBtn) {
                this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');
                generateBtn.disabled = true;
            }
            
            console.log('发送反派AI建议请求到服务器:', stories);
            
            // 通过WebSocket发送请求到服务器
            if (this.socket && this.isConnected) {
                this.socket.emit('generate-villain-suggestion', {
                    stories: stories
                });
            } else {
                console.error('WebSocket未连接');
                this.showError('errorNetworkIssue');
                if (generateBtn) {
                    this.setTranslatedText(generateBtn, 'generateSuggestionAndImageButton', 'Generate Suggestion & Image');
                    generateBtn.disabled = false;
                }
            }
            
        } else if (type === 'weapon') {
            generateBtn = document.getElementById('generateWeaponSuggestionAndImage');
            
            // 收集所有玩家的英雄故事
            const heroStories = [];
            for (let i = 1; i <= 3; i++) {
                const heroStoryTextarea = document.getElementById(`heroStory${i}`);
                if (heroStoryTextarea && heroStoryTextarea.value.trim()) {
                    heroStories.push({
                        playerId: i,
                        story: heroStoryTextarea.value.trim()
                    });
                }
            }
            
            // 收集反派故事（从当前房间数据中获取）
            const villainStories = [];
            if (this.roomData && this.roomData.villain && this.roomData.villain.stories) {
                Object.keys(this.roomData.villain.stories).forEach(playerId => {
                    const story = this.roomData.villain.stories[playerId];
                    if (story && story.trim()) {
                        villainStories.push({
                            playerId: playerId,
                            story: story.trim()
                        });
                    }
                });
            }
            
            // 收集所有玩家的武器故事
            const weaponStories = [];
            for (let i = 1; i <= 3; i++) {
                const weaponStoryTextarea = document.getElementById(`weaponStoryPlayer${i}`);
                if (weaponStoryTextarea && weaponStoryTextarea.value.trim()) {
                    weaponStories.push({
                        playerId: i,
                        story: weaponStoryTextarea.value.trim()
                    });
                }
            }
            
            // 合并所有故事
            const allStories = [...heroStories, ...villainStories, ...weaponStories];
            
            if (allStories.length === 0) {
                this.showError('errorInsufficientStoryContent');
                return;
            }

            // 显示生成中状态
            if (generateBtn) {
                this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');
                generateBtn.disabled = true;
            }

            try {
                // 直接请求服务端生成建议+图片（图像生成接口）
                if (this.socket && this.isConnected) {
                    const stories = weaponStories.length ? weaponStories : allStories.filter(s => s.type === 'weapon');
                    this.socket.emit('generate-weapon-suggestion', { stories });
                } else {
                    console.error('WebSocket未连接');
                    this.showError('errorNetworkIssue');
                    if (generateBtn) {
                        this.setTranslatedText(generateBtn, 'generateImageButton', 'Generate Image');
                        generateBtn.disabled = false;
                    }
                }

            } catch (error) {
                console.error(`${type}建议生成失败:`, error);
                const typeLabel = type === 'villain'
                    ? this.translate('villainButton', 'Villain')
                    : this.translate('weaponButton', 'Weapon');
                const message = this.translate('errorTypeImageGeneration', '{type} image generation failed: {message}', {
                    type: typeLabel,
                    message: error.message || ''
                });
                this.showError(message);
                if (generateBtn) {
                    this.setTranslatedText(generateBtn, 'generateImageButton', 'Generate Image');
                    generateBtn.disabled = false;
                }
            }
        }
    }

    // 生成反派图像
    async generateVillainImage(suggestion) {
        try {
            const imageUrl = await window.aiService.generateImage(suggestion, 'villain', '1:1');
            
            const villainAiImagePreview = document.getElementById('villainAiImagePreview');
            const villainGeneratedImage = document.getElementById('villainGeneratedImage');
            
            if (villainAiImagePreview) {
                const altText = this.translate('villainGeneratedImageAlt', 'Generated villain image');
                villainAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${altText}" style="max-width: 100%; height: auto;">`;
            }
            
            if (villainGeneratedImage) {
                villainGeneratedImage.classList.remove('hidden');
            }
            
        } catch (error) {
            console.error('反派图像生成失败:', error);
        }
    }

    // 生成武器图像
    async generateWeaponImage(suggestion) {
        try {
            const imageUrl = await window.aiService.generateImage(suggestion, 'weapon', '1:1');
            
            const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
            const weaponGeneratedImage = document.getElementById('weaponGeneratedImage');
            
            if (weaponAiImagePreview) {
                const altText = this.translate('weaponGeneratedImageAlt', 'Generated weapon image');
                weaponAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${altText}" style="max-width: 100%; height: auto;">`;
            }
            
            if (weaponGeneratedImage) {
                weaponGeneratedImage.classList.remove('hidden');
            }
            
            
            
        } catch (error) {
            console.error('武器图像生成失败:', error);
        }
    }

    // 确认反派AI图像
    confirmVillainAIImage() {
        const villainAiImagePreview = document.getElementById('villainAiImagePreview');
        const villainImagePreview = document.getElementById('villainImagePreview');
        
        if (villainAiImagePreview && villainImagePreview) {
            const img = villainAiImagePreview.querySelector('img');
            if (img) {
                villainImagePreview.innerHTML = `<img src="${img.src}" alt="${translateText('villainGeneratedImageAlt', 'Villain image')}" style="max-width: 100%; height: auto;">`;
                console.log('已确认使用反派AI生成的图像');
                
                // 更新反派按钮的背景图像
                const villainButton = document.getElementById('villain');
                const villainButtonImage = document.getElementById('villain-image');
                if (villainButton && villainButtonImage) {
                    // 方法1：应用到btn-image div
                    villainButtonImage.style.backgroundImage = `url(${img.src})`;
                    villainButtonImage.style.backgroundSize = 'cover';
                    villainButtonImage.style.backgroundPosition = 'center';
                    villainButtonImage.style.backgroundRepeat = 'no-repeat';
                    
                    // 方法2：添加has-image类来改变按钮样式
                    villainButton.classList.add('has-image');
                    
                    console.log('已更新反派按钮图像');
                }
                
                // 发送图像到服务器保存，并通知关闭所有反派页面
                if (this.socket && this.isConnected) {
                    this.socket.emit('villain-image-confirmed', {
                        image: img.src,
                        confirmedImage: img.src,
                        closeAllVillainModals: true
                    });
                }
                
                // 隐藏生成结果
                const villainGeneratedImage = document.getElementById('villainGeneratedImage');
                if (villainGeneratedImage) {
                    villainGeneratedImage.classList.add('hidden');
                }

                // 关闭反派模态框
                this.closeVillainModal();
                
                // 广播关闭所有反派模态框的消息
                this.broadcastCloseAllVillainModals();
            }
        }
    }

    // 重新生成反派图像
    async regenerateVillainImage() {
        const aiSuggestionText = document.getElementById('villainAiSuggestionText');
        if (aiSuggestionText && aiSuggestionText.textContent) {
            await this.generateVillainImage(aiSuggestionText.textContent);
        }
    }

    // 确认武器AI图像
    confirmWeaponAIImage() {
        const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
        const weaponImagePreview = document.getElementById('weaponImagePreview');
        
        if (weaponAiImagePreview && weaponImagePreview) {
            const img = weaponAiImagePreview.querySelector('img');
            if (img) {
                weaponImagePreview.innerHTML = `<img src="${img.src}" alt="${translateText('weaponGeneratedImageAlt', 'Weapon image')}" style="max-width: 100%; height: auto;">`;
                console.log('已确认使用武器AI生成的图像');
                
                // 更新武器按钮的背景图像
                const weaponButton = document.getElementById('weapon');
                const weaponButtonImage = document.getElementById('weapon-image');
                if (weaponButton && weaponButtonImage) {
                    weaponButtonImage.style.backgroundImage = `url(${img.src})`;
                    weaponButtonImage.style.backgroundSize = 'cover';
                    weaponButtonImage.style.backgroundPosition = 'center';
                    weaponButtonImage.style.backgroundRepeat = 'no-repeat';
                    weaponButton.classList.add('has-image');
                    console.log('已更新武器按钮图像');
                }
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected) {
                    this.socket.emit('weapon-update', {
                        image: img.src
                    });
                }
                
                // 隐藏生成结果
                const weaponGeneratedImage = document.getElementById('weaponGeneratedImage');
                if (weaponGeneratedImage) {
                    weaponGeneratedImage.classList.add('hidden');
                }

                // 关闭武器模态框
                this.closeWeaponModal();
            }
        }
    }

    // 重新生成武器图像
    async regenerateWeaponImage() {
        const weaponAiSuggestionText = document.getElementById('weaponAiSuggestionText');
        if (weaponAiSuggestionText && weaponAiSuggestionText.textContent) {
            await this.generateWeaponImage(weaponAiSuggestionText.textContent);
        }
    }

    // 文件上传和拍照功能
    setupFileUpload() {
        console.log('开始设置文件上传监听器...');
        
        // 英雄文件上传
        const heroFileInput = document.getElementById('heroFileInput');
        if (heroFileInput) {
            heroFileInput.addEventListener('change', (e) => this.handleHeroFileUpload(e));
            console.log('已绑定heroFileInput事件监听器');
        } else {
            console.log('未找到heroFileInput元素');
        }

        // 各个英雄的文件上传
        for (let i = 1; i <= 3; i++) {
            const fileInput = document.getElementById(`fileInput${i}`);
            if (fileInput) {
                fileInput.addEventListener('change', (e) => this.handleHeroFileUploadForHero(e, i));
                console.log(`已绑定fileInput${i}事件监听器`);
            } else {
                console.log(`未找到fileInput${i}元素`);
            }
        }

        // 反派文件上传
        const villainFileInput = document.getElementById('villainFileInput');
        if (villainFileInput) {
            villainFileInput.addEventListener('change', (e) => this.handleVillainFileUpload(e));
            console.log('已绑定villainFileInput事件监听器');
        } else {
            console.log('未找到villainFileInput元素');
        }

        // 武器文件上传
        const weaponFileInput = document.getElementById('weaponFileInput');
        if (weaponFileInput) {
            weaponFileInput.addEventListener('change', (e) => this.handleWeaponFileUpload(e));
            console.log('已绑定weaponFileInput事件监听器');
        } else {
            console.log('未找到weaponFileInput元素');
        }
        
        console.log('文件上传监听器设置完成');
    }

    handleHeroFileUpload(event) {
        const file = event.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                const currentHeroImagePreview = document.getElementById('currentHeroImagePreview');
                if (currentHeroImagePreview) {
                    currentHeroImagePreview.innerHTML = `<img src="${e.target.result}" alt="${translateText('heroGeneratedImageAlt', 'Hero image')}" style="max-width: 100%; height: auto;">`;
                }
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected && this.currentPlayer) {
                    this.socket.emit('hero-update', {
                        heroId: this.getCurrentPlayerId(),
                        image: e.target.result
                    });
                }
            };
            reader.readAsDataURL(file);
        }
    }

    handleHeroFileUploadForHero(event, heroNumber) {
        console.log('触发英雄图片上传事件:', { heroNumber, hasFile: !!event.target.files[0] });
        const file = event.target.files[0];
        if (file) {
            console.log('开始处理文件:', { fileName: file.name, fileSize: file.size, fileType: file.type });
            const reader = new FileReader();
            reader.onload = (e) => {
                console.log('文件读取完成，准备发送到服务器:', { heroNumber, dataLength: e.target.result.length });
                
                // 更新英雄按钮的图像 - 修复元素ID
                const heroButton = document.getElementById(`hero${heroNumber}`);
                if (heroButton) {
                    heroButton.style.backgroundImage = `url(${e.target.result})`;
                    heroButton.style.backgroundSize = 'cover';
                    heroButton.style.backgroundPosition = 'center';
                    heroButton.style.backgroundRepeat = 'no-repeat';
                    console.log('已更新英雄按钮图像显示:', `hero${heroNumber}`);
                } else {
                    console.error('未找到英雄按钮元素:', `hero${heroNumber}`);
                }
                
                // 同时更新模态框中的图片预览
                const heroImageElement = document.getElementById(`heroImage${heroNumber}`);
                const heroImagePlaceholder = document.getElementById(`heroImagePlaceholder${heroNumber}`);
                if (heroImageElement && heroImagePlaceholder) {
                    heroImageElement.src = e.target.result;
                    heroImageElement.style.display = 'block';
                    heroImagePlaceholder.style.display = 'none';
                    console.log('已更新模态框中的图片预览:', `heroImage${heroNumber}`);
                } else {
                    console.error('未找到图片预览元素:', { heroImage: !!heroImageElement, placeholder: !!heroImagePlaceholder });
                }
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected) {
                    console.log('发送hero-update事件到服务器:', { heroNumber, socketConnected: this.isConnected });
                    this.socket.emit('hero-update', {
                        heroId: heroNumber,
                        image: e.target.result
                    });
                } else {
                    console.error('无法发送到服务器:', { hasSocket: !!this.socket, isConnected: this.isConnected });
                }
            };
            reader.readAsDataURL(file);
        } else {
            console.log('没有选择文件');
        }
    }

    handleVillainFileUpload(event) {
        console.log('触发反派图片上传事件:', { hasFile: !!event.target.files[0] });
        const file = event.target.files[0];
        if (file) {
            console.log('开始处理反派文件:', { fileName: file.name, fileSize: file.size, fileType: file.type });
            const reader = new FileReader();
            reader.onload = (e) => {
                console.log('反派文件读取完成，准备更新预览');
                const villainImage = document.getElementById('villainImage');
                const villainImagePlaceholder = document.getElementById('villainImagePlaceholder');
                if (villainImage && villainImagePlaceholder) {
                    villainImage.src = e.target.result;
                    villainImage.style.display = 'block';
                    villainImagePlaceholder.style.display = 'none';
                    // 标记这是用户刚上传的图片，防止被服务器数据覆盖
                    villainImage.dataset.userUploaded = 'true';
                    villainImage.dataset.uploadTime = Date.now();
                    console.log('已更新反派图片预览，并标记为用户上传');
                } else {
                    console.warn('未找到反派图片预览元素，直接发送到服务器保存');
                }
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected) {
                    console.log('发送villain-update事件到服务器');
                    this.socket.emit('villain-update', {
                        playerId: this.getCurrentPlayerId(),
                        image: e.target.result
                    });
                } else {
                    console.error('无法发送到服务器:', { hasSocket: !!this.socket, isConnected: this.isConnected });
                }
            };
            reader.readAsDataURL(file);
        } else {
            console.log('没有选择反派文件');
        }
    }

    handleWeaponFileUpload(event) {
        const file = event.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                const weaponImage = document.getElementById('weaponImage');
                const weaponImagePlaceholder = document.getElementById('weaponImagePlaceholder');
                if (weaponImage && weaponImagePlaceholder) {
                    weaponImage.src = e.target.result;
                    weaponImage.style.display = 'block';
                    weaponImagePlaceholder.style.display = 'none';
                    // 标记这是用户刚上传的图片，防止被服务器数据覆盖
                    weaponImage.dataset.userUploaded = 'true';
                    weaponImage.dataset.uploadTime = Date.now();
                    console.log('已更新武器图片预览，并标记为用户上传');
                } else {
                    console.error('未找到武器图片预览元素:', { weaponImage: !!weaponImage, placeholder: !!weaponImagePlaceholder });
                }
                
                // 发送图像到服务器保存
                if (this.socket && this.isConnected) {
                    this.socket.emit('weapon-update', {
                        image: e.target.result
                    });
                }
            };
            reader.readAsDataURL(file);
        }
    }

    // 设置英雄故事编辑事件监听器
    setupHeroStoryListeners() {
        for (let i = 1; i <= 3; i++) {
            const heroStoryTextarea = document.getElementById(`heroStory${i}`);
            if (heroStoryTextarea) {
                heroStoryTextarea.addEventListener('input', (e) => {
                    if (this.socket && this.isConnected) {
                        this.socket.emit('hero-update', {
                            heroId: i,
                            story: e.target.value
                        });
                    }
                });
            }
        }
    }

    // 设置反派故事编辑事件监听器
    setupVillainStoryListeners() {
        console.log('设置反派故事监听器');
        
        // 移除已存在的监听器
        const villainStoryTextarea = document.getElementById('villainStory');
        if (villainStoryTextarea) {
            // 克隆元素以移除所有事件监听器
            const newTextarea = villainStoryTextarea.cloneNode(true);
            villainStoryTextarea.parentNode.replaceChild(newTextarea, villainStoryTextarea);
            
            // 添加新的监听器
            newTextarea.addEventListener('input', (e) => {
                console.log('反派故事输入变化:', e.target.value);
                if (this.socket && this.isConnected) {
                    this.socket.emit('villain-update', {
                        story: e.target.value
                    });
                }
            });
        }

        // 完成创作按钮监听器
        const completeVillainCreation = document.getElementById('completeVillainCreation');
        if (completeVillainCreation) {
            // 克隆元素以移除所有事件监听器
            const newButton = completeVillainCreation.cloneNode(true);
            completeVillainCreation.parentNode.replaceChild(newButton, completeVillainCreation);
            
            // 添加新的监听器
            newButton.addEventListener('click', (e) => {
                console.log('点击完成创作按钮');
                e.preventDefault();
                this.completeVillainCreation();
            });
        }

        // AI建议按钮监听器
        const generateAiSuggestion = document.getElementById('generateAiSuggestion');
        if (generateAiSuggestion) {
            // 克隆元素以移除所有事件监听器
            const newGenerateButton = generateAiSuggestion.cloneNode(true);
            generateAiSuggestion.parentNode.replaceChild(newGenerateButton, generateAiSuggestion);
            
            // 添加新的监听器
            newGenerateButton.addEventListener('click', (e) => {
                console.log('点击AI建议按钮');
                e.preventDefault();
                this.generateVillainAiSuggestion();
            });
        }

        // 生成图片按钮监听器
        const generateVillainImage = document.getElementById('generateVillainImage');
        if (generateVillainImage) {
            generateVillainImage.addEventListener('click', (e) => {
                console.log('点击生成图片按钮');
                e.preventDefault();
                this.generateVillainImageFromSuggestion();
            });
        }
    }

    // 完成反派创作
    completeVillainCreation() {
        const villainStory = document.getElementById('villainStory').value.trim();
        if (!villainStory) {
            alert(this.translate('villainStoryRequiredAlert', 'Please fill in the villain story first.'));
            return;
        }

        // 更新按钮状态
        const completeBtn = document.getElementById('completeVillainCreation');
        completeBtn.classList.add('completed');
        this.setTranslatedText(completeBtn, 'creationCompletedText', 'Creation Complete');
        completeBtn.disabled = true;

        // 显示完成勾选
        const myCompletionStatus = document.getElementById('myVillainCompletionStatus');
        if (myCompletionStatus) {
            myCompletionStatus.classList.remove('hidden');
        }

        // 发送完成状态到服务器
        if (this.socket && this.isConnected) {
            this.socket.emit('villain-completion', {
                completed: true,
                story: villainStory
            });
        }
    }

    // 保存反派故事到本地存储
    saveVillainStoriesToLocal(stories) {
        try {
            const timestamp = new Date().toISOString();
            const storageData = {
                timestamp: timestamp,
                stories: stories,
                roomId: this.roomId || 'unknown',
                sessionId: this.sessionId || Date.now().toString()
            };
            
            // 保存到localStorage
            localStorage.setItem('villainStories_latest', JSON.stringify(storageData));
            
            // 保存到历史记录（最多保留10条）
            const historyKey = 'villainStories_history';
            let history = JSON.parse(localStorage.getItem(historyKey) || '[]');
            history.unshift(storageData);
            if (history.length > 10) {
                history = history.slice(0, 10);
            }
            localStorage.setItem(historyKey, JSON.stringify(history));
            
            console.log('反派故事已保存到本地存储:', storageData);
            return storageData;
        } catch (error) {
            console.error('保存反派故事到本地存储失败:', error);
            return null;
        }
    }

    // 从本地存储获取反派故事
    getVillainStoriesFromLocal() {
        try {
            const latest = localStorage.getItem('villainStories_latest');
            if (latest) {
                return JSON.parse(latest);
            }
            return null;
        } catch (error) {
            console.error('从本地存储获取反派故事失败:', error);
            return null;
        }
    }

    // 生成反派AI建议
    async generateVillainAiSuggestion() {
        try {
            const generateBtn = document.getElementById('generateAiSuggestion');
            generateBtn.disabled = true;
            this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');

            // 收集所有玩家的英雄故事
            const heroStories = [];
            for (let i = 1; i <= 3; i++) {
                const heroStoryTextarea = document.getElementById(`heroStory${i}`);
                if (heroStoryTextarea && heroStoryTextarea.value.trim()) {
                    heroStories.push({
                        playerId: i,
                        story: heroStoryTextarea.value.trim(),
                        type: 'hero'
                    });
                }
            }

            // 收集所有玩家的反派故事
            const villainStories = [];
            for (let i = 1; i <= 3; i++) {
                const storyTextarea = document.getElementById(`villainStoryPlayer${i}`);
                if (storyTextarea && storyTextarea.value.trim()) {
                    villainStories.push({
                        playerId: i,
                        story: storyTextarea.value.trim(),
                        type: 'villain'
                    });
                }
            }

            if (heroStories.length === 0 && villainStories.length === 0) {
                alert(this.translate('alertNoHeroOrVillainStories', 'No hero or villain stories found.'));
                generateBtn.disabled = false;
                this.setTranslatedText(generateBtn, 'aiSuggestionTitle', 'AI Suggestion');
                return;
            }

            // 合并所有故事数据
            const allStories = [...heroStories, ...villainStories];

            // 保存故事到本地存储
            const savedData = this.saveVillainStoriesToLocal(villainStories);
            
            // 发送到服务器生成AI建议（不生成图片），包含英雄和反派故事
            if (this.socket && this.isConnected) {
                this.socket.emit('generate-villain-ai-suggestion', {
                    heroStories: heroStories,
                    villainStories: villainStories,
                    allStories: allStories,
                    localStorageId: savedData ? savedData.sessionId : null,
                    timestamp: savedData ? savedData.timestamp : new Date().toISOString()
                });
            }

        } catch (error) {
            console.error('生成反派AI建议时出错:', error);
            alert(this.translate('alertGenerationFailedRetry', 'Generation failed, please try again.'));
            const generateBtn = document.getElementById('generateAiSuggestion');
            generateBtn.disabled = false;
            this.setTranslatedText(generateBtn, 'aiSuggestionTitle', 'AI Suggestion');
        }
    }

    // 根据AI建议生成反派图片
    async generateVillainImageFromSuggestion() {
        try {
            const aiSuggestionText = document.getElementById('aiSuggestionText');
            if (!aiSuggestionText || !aiSuggestionText.textContent.trim()) {
                alert(this.translate('alertGenerateSuggestionFirst', 'Please generate an AI suggestion first.'));
                return;
            }

            const generateBtn = document.getElementById('generateVillainImage');
            if (generateBtn) {
                generateBtn.disabled = true;
                this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');
            }

            // 由服务端生成并保存图片，提升稳定性并落盘
            const suggestion = aiSuggestionText.textContent.trim();
            if (this.socket && this.isConnected) {
                this.socket.emit('generate-villain-image-from-suggestion', { suggestion });
            }

        } catch (error) {
            console.error('根据AI建议生成反派图片时出错:', error);
            alert(this.translate('alertGenerationFailedRetry', 'Generation failed, please try again.'));
            const generateBtn = document.getElementById('generateVillainImage');
            if (generateBtn) {
                generateBtn.disabled = false;
                this.setTranslatedText(generateBtn, 'generateFromSuggestionButton', 'Create Image from Suggestion');
            }
        }
    }

    // 生成武器AI建议
    async generateWeaponAiSuggestion() {
        try {
            const generateBtn = document.getElementById('generateWeaponAiSuggestion');
            generateBtn.disabled = true;
            this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');

            // 收集所有玩家的英雄故事
            const heroStories = [];
            for (let i = 1; i <= 3; i++) {
                const heroStoryTextarea = document.getElementById(`heroStory${i}`);
                if (heroStoryTextarea && heroStoryTextarea.value.trim()) {
                    heroStories.push({
                        playerId: i,
                        story: heroStoryTextarea.value.trim(),
                        type: 'hero'
                    });
                }
            }

            // 收集所有玩家的武器故事
            const weaponStories = [];
            for (let i = 1; i <= 3; i++) {
                const storyTextarea = document.getElementById(`weaponStoryPlayer${i}`);
                if (storyTextarea && storyTextarea.value.trim()) {
                    weaponStories.push({
                        playerId: i,
                        story: storyTextarea.value.trim(),
                        type: 'weapon'
                    });
                }
            }

            if (heroStories.length === 0 && weaponStories.length === 0) {
                alert(this.translate('alertNoHeroOrWeaponStories', 'No hero or weapon stories found.'));
                generateBtn.disabled = false;
                this.setTranslatedText(generateBtn, 'generateAiSuggestionButton', 'Generate AI Suggestion');
                return;
            }

            // 合并所有故事数据
            const allStories = [...heroStories, ...weaponStories];

            // 保存故事到本地存储
            const savedData = this.saveWeaponStoriesToLocal(weaponStories);
            
            // 发送到服务器生成AI建议（不生成图片），包含英雄和武器故事
            if (this.socket && this.isConnected) {
                this.socket.emit('generate-weapon-ai-suggestion', {
                    heroStories: heroStories,
                    weaponStories: weaponStories,
                    allStories: allStories,
                    localStorageId: savedData ? savedData.sessionId : null,
                    timestamp: savedData ? savedData.timestamp : new Date().toISOString()
                });
            }

        } catch (error) {
            console.error('生成武器AI建议时出错:', error);
            alert(this.translate('alertGenerationFailedRetry', 'Generation failed, please try again.'));
            const generateBtn = document.getElementById('generateWeaponAiSuggestion');
            generateBtn.disabled = false;
            this.setTranslatedText(generateBtn, 'generateAiSuggestionButton', 'Generate AI Suggestion');
        }
    }

    // 根据AI建议生成武器图片
    // 中间按钮逻辑已移除，生成图片统一由"生成图片"按钮触发

    // 保存武器故事到本地存储
    saveWeaponStoriesToLocal(stories) {
        try {
            const timestamp = new Date().toISOString();
            const storageData = {
                timestamp: timestamp,
                stories: stories,
                roomId: this.roomId || 'unknown',
                sessionId: this.sessionId || Date.now().toString()
            };
            
            // 保存到localStorage
            localStorage.setItem('weaponStories_latest', JSON.stringify(storageData));
            
            // 保存到历史记录（最多保留10条）
            const historyKey = 'weaponStories_history';
            let history = JSON.parse(localStorage.getItem(historyKey) || '[]');
            history.unshift(storageData);
            if (history.length > 10) {
                history = history.slice(0, 10);
            }
            localStorage.setItem(historyKey, JSON.stringify(history));
            
            console.log('武器故事已保存到本地存储:', storageData);
            return storageData;
        } catch (error) {
            console.error('保存武器故事到本地存储失败:', error);
            return null;
        }
    }

    // 生成反派建议和图片（保留原有功能用于兼容）
    async generateVillainSuggestionAndImage() {
        try {
            const generateBtn = document.getElementById('generateSuggestionAndImage');
            if (generateBtn) {
                generateBtn.disabled = true;
                this.setTranslatedText(generateBtn, 'statusGenerating', 'Generating...');
            }

            // 收集所有玩家的反派故事
            const stories = [];
            for (let i = 1; i <= 3; i++) {
                const storyTextarea = document.getElementById(`villainStoryPlayer${i}`);
                if (storyTextarea && storyTextarea.value.trim()) {
                    stories.push({
                        playerId: i,
                        story: storyTextarea.value.trim()
                    });
                }
            }

            if (stories.length === 0) {
                alert(this.translate('alertNoVillainStories', 'No villain stories found.'));
                if (generateBtn) {
                    generateBtn.disabled = false;
                    this.setTranslatedText(generateBtn, 'generateImageButton', 'Generate Image');
                }
                return;
            }

            // 发送到服务器生成AI建议和图片
            if (this.socket && this.isConnected) {
                this.socket.emit('generate-villain-suggestion', {
                    stories: stories
                });
            }

        } catch (error) {
            console.error('生成反派建议和图片时出错:', error);
            alert(this.translate('alertGenerationFailedRetry', 'Generation failed, please try again.'));
            const generateBtn = document.getElementById('generateSuggestionAndImage');
            if (generateBtn) {
                generateBtn.disabled = false;
                this.setTranslatedText(generateBtn, 'generateImageButton', 'Generate Image');
            }
        }
    }



    // 实时同步事件处理方法
    handleHeroUpdate(data) {
        const { heroId, heroData, updatedBy } = data;
        console.log(`英雄${heroId}数据更新，更新者:`, updatedBy);
        
        // 更新英雄故事内容
        if (heroData.story !== undefined) {
            const heroStoryTextarea = document.getElementById(`heroStory${heroId}`);
            if (heroStoryTextarea && heroStoryTextarea.value !== heroData.story) {
                heroStoryTextarea.value = heroData.story;
            }
        }
        
        // 更新英雄图片
        if (heroData.image) {
            const heroButton = document.getElementById(`hero${heroId}`);
            if (heroButton) {
                heroButton.style.backgroundImage = `url(${heroData.image})`;
                heroButton.style.backgroundSize = 'cover';
                heroButton.style.backgroundPosition = 'center';
                heroButton.style.backgroundRepeat = 'no-repeat';
            }
        }
        
        // 更新生成的图片
        if (heroData.generatedImage) {
            const aiImagePreview = document.getElementById(`aiImagePreview${heroId}`);
            if (aiImagePreview) {
                aiImagePreview.innerHTML = `<img src="${heroData.generatedImage}" alt="${this.translate('heroGeneratedImageAlt', 'Generated hero image')}" style="max-width: 100%; height: auto;">`;
            }
        }
    }
    
    handleVillainUpdate(data) {
        const { villainData, updatedBy, story, playerId } = data;
        console.log('反派数据更新，更新者:', updatedBy, '当前玩家:', this.currentPlayer?.id);
        
        // 更新单个玩家的反派故事内容
        if (story !== undefined && playerId) {
            // 如果是当前玩家的更新，同时更新主文本框
            if (String(playerId) === String(this.currentPlayer?.id)) {
                const villainStoryTextarea = document.getElementById('villainStory');
                if (villainStoryTextarea && villainStoryTextarea.value !== story) {
                    villainStoryTextarea.value = story;
                }
            }
            
            // 更新其他玩家显示区域
            const villainStoryPlayerTextarea = document.getElementById(`villainStoryPlayer${playerId}`);
            if (villainStoryPlayerTextarea && villainStoryPlayerTextarea.value !== story) {
                villainStoryPlayerTextarea.value = story;
            }
        }
        
        // 更新反派故事内容（兼容旧格式）
        if (villainData && villainData.stories) {
            for (const [playerId, story] of Object.entries(villainData.stories)) {
                // 如果是当前玩家的故事，更新主文本框
                if (String(playerId) === String(this.currentPlayer?.id)) {
                    const villainStoryTextarea = document.getElementById('villainStory');
                    if (villainStoryTextarea && villainStoryTextarea.value !== story) {
                        villainStoryTextarea.value = story;
                    }
                }
                
                // 更新其他玩家显示区域
                const villainStoryPlayerTextarea = document.getElementById(`villainStoryPlayer${playerId}`);
                if (villainStoryPlayerTextarea && villainStoryPlayerTextarea.value !== story) {
                    villainStoryPlayerTextarea.value = story;
                }
            }
        }
        
        // 更新反派图片
        if (villainData && villainData.image) {
            const villainButton = document.getElementById('villain');
            if (villainButton) {
                let imageUrl = villainData.image;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                } else {
                    imageUrl = null;
                }
                villainButton.style.backgroundImage = `url(${imageUrl})`;
                villainButton.style.backgroundSize = 'cover';
                villainButton.style.backgroundPosition = 'center';
                villainButton.style.backgroundRepeat = 'no-repeat';
            }
            
            const villainImage = document.getElementById('villainImage');
            const villainImagePlaceholder = document.getElementById('villainImagePlaceholder');
            if (villainImage && villainImagePlaceholder) {
                // 检查是否是用户刚上传的图片，如果是则不覆盖显示
                if (villainImage.dataset.userUploaded === 'true' && villainImage.dataset.uploadTime) {
                    const uploadTime = parseInt(villainImage.dataset.uploadTime);
                    const now = Date.now();
                    if (now - uploadTime < 30000) { // 30秒内
                        console.log('检测到用户刚上传的图片，不覆盖显示');
                        return;
                    }
                }
                
                let imageUrl = villainData.image;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                } else {
                    imageUrl = null;
                }
                if (imageUrl) {
                    villainImage.src = imageUrl;
                    villainImage.style.display = 'block';
                    villainImagePlaceholder.style.display = 'none';
                    // 清除用户上传标记
                    villainImage.dataset.userUploaded = 'false';
                    console.log('已更新反派图片显示:', imageUrl);
                }
            }
        }
        
        // 更新生成的反派图片
        if (villainData && villainData.generatedImage) {
            const villainAiImagePreview = document.getElementById('villainAiImagePreview');
            if (villainAiImagePreview) {
                let imageUrl = villainData.generatedImage;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                    villainAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${this.translate('villainGeneratedImageAlt', 'Generated villain image')}" style="max-width: 100%; height: auto;">`;
                }
            }
        }
    }

    // 处理反派完成状态更新
    handleVillainCompletion(data) {
        const { playerId, completed, allPlayersCompleted, completedPlayers } = data;
        console.log('反派完成状态更新:', data, '当前玩家:', this.currentPlayer?.id);
        
        // 更新指定玩家的完成状态
        if (playerId && completed) {
            // 如果是当前玩家，更新"我的反派故事"的完成状态
            if (String(playerId) === String(this.currentPlayer?.id)) {
                const myCompletionStatus = document.getElementById('myVillainCompletionStatus');
                if (myCompletionStatus) {
                    myCompletionStatus.classList.remove('hidden');
                }
                
                // 更新完成按钮状态
                const completeBtn = document.getElementById('completeVillainCreation');
                if (completeBtn) {
                    completeBtn.classList.add('completed');
                    this.setTranslatedText(completeBtn, 'creationCompletedText', 'Creation Complete');
                    completeBtn.disabled = true;
                }
            }
            
            // 更新其他玩家的完成状态显示
            const completionStatus = document.getElementById(`player${playerId}VillainCompletionStatus`);
            if (completionStatus) {
                completionStatus.classList.remove('hidden');
            }
        }
        
        // 如果所有玩家都完成了，显示生成图片按钮
        if (allPlayersCompleted) {
            const allPlayersCompleteSection = document.getElementById('allPlayersCompleteSection');
            if (allPlayersCompleteSection) {
                allPlayersCompleteSection.classList.remove('hidden');
            }
        }
    }

    // 处理反派AI建议生成结果
    handleVillainSuggestionGenerated(data) {
        const { aiSuggestion, selectedVillain, generatedImageUrl, error } = data;
        console.log('反派AI建议生成结果:', data);
        console.log('开始处理AI建议显示...');
        
        const generateBtn = document.getElementById('generateSuggestionAndImage');
        if (generateBtn) {
            generateBtn.disabled = false;
            this.setTranslatedText(generateBtn, 'generateImageButton', 'Generate Image');
            console.log('已重置生成按钮状态');
        }
        
        if (error) {
            console.error('AI建议生成错误:', error);
            alert(this.translate('alertGenerationFailedWithMessage', 'Generation failed: {message}', { message: error }));
            return;
        }
        
        // 显示AI建议
        if (aiSuggestion) {
            console.log('准备显示AI建议:', aiSuggestion);
            const aiSuggestionText = document.getElementById('villainAiSuggestionText');
            console.log('aiSuggestionText元素:', aiSuggestionText);
            if (aiSuggestionText) {
                aiSuggestionText.textContent = aiSuggestion;
                console.log('已设置AI建议文本');
            } else {
                console.error('未找到aiSuggestionText元素');
            }
            
            const aiSuggestionResult = document.getElementById('villainAiSuggestionResult');
            console.log('aiSuggestionResult元素:', aiSuggestionResult);
            if (aiSuggestionResult) {
                aiSuggestionResult.classList.remove('hidden');
                console.log('已显示AI建议结果区域');
            } else {
                console.error('未找到aiSuggestionResult元素');
            }
        } else {
            console.warn('没有AI建议内容');
        }
        
        // 显示选中的反派信息
        if (selectedVillain) {
            const selectedVillainStory = document.getElementById('selectedVillainStory');
            if (selectedVillainStory) {
                selectedVillainStory.innerHTML = `<h5>Player ${selectedVillain.playerId}'s villain story:</h5><p>${selectedVillain.story}</p>`;
            }
        }
        
        // 显示生成的图片
        if (generatedImageUrl) {
            const villainAiImagePreview = document.getElementById('villainAiImagePreview');
            if (villainAiImagePreview) {
                let imageUrl = generatedImageUrl;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                    villainAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${this.translate('villainGeneratedImageAlt', 'Generated villain image')}" style="max-width: 100%; height: auto;">`;
                }
            }
            
            const villainGeneratedImage = document.getElementById('villainGeneratedImage');
            if (villainGeneratedImage) {
                villainGeneratedImage.classList.remove('hidden');
            }
        } else {
            // 当图片生成失败时显示提示信息
            const villainAiImagePreview = document.getElementById('villainAiImagePreview');
            if (villainAiImagePreview) {
                villainAiImagePreview.innerHTML = `
                    <div style="
                        padding: 20px;
                        text-align: center;
                        background: #f8f9fa;
                        border: 2px dashed #dee2e6;
                        border-radius: 8px;
                        color: #6c757d;
                    ">
                        <p style="margin: 0; font-size: 14px;">⚠️ 图片生成暂时不可用</p>
                        <p style="margin: 5px 0 0 0; font-size: 12px;">AI服务连接超时，请稍后重试</p>
                    </div>
                `;
            }
            
            const villainGeneratedImage = document.getElementById('villainGeneratedImage');
            if (villainGeneratedImage) {
                villainGeneratedImage.classList.remove('hidden');
            }
        }
    }

    // 处理反派AI建议生成结果（仅建议）
    handleVillainAiSuggestionGenerated(data) {
        const { aiSuggestion, error, localStorageId, storageConfirmed } = data;
        console.log('反派AI建议生成结果（仅建议）:', data);
        
        const generateBtn = document.getElementById('generateAiSuggestion');
        if (generateBtn) {
            generateBtn.disabled = false;
            this.setTranslatedText(generateBtn, 'aiSuggestionTitle', 'AI Suggestion');
        }
        
        if (error) {
            alert(this.translate('alertGenerationFailedWithMessage', 'Generation failed: {message}', { message: error }));
            return;
        }
        
        // 显示AI建议
        if (aiSuggestion) {
            const aiSuggestionText = document.getElementById('villainAiSuggestionText');
            if (aiSuggestionText) {
                aiSuggestionText.textContent = aiSuggestion;
            }
            
            const aiSuggestionResult = document.getElementById('villainAiSuggestionResult');
            if (aiSuggestionResult) {
                aiSuggestionResult.classList.remove('hidden');
            }
            
            // 显示"根据AI建议生成图片"按钮
            const generateImageBtn = document.getElementById('generateVillainImage');
            if (generateImageBtn) {
                generateImageBtn.style.display = 'inline-block';
            }
        }
        
        // 显示存储确认信息
        if (storageConfirmed && localStorageId) {
            console.log('✅ 反派故事已成功保存到本地存储，存储ID:', localStorageId);
            
            // 在页面上显示存储确认提示
            const storageStatus = document.createElement('div');
            storageStatus.className = 'storage-confirmation';
            storageStatus.style.cssText = `
                background: #d4edda;
                color: #155724;
                border: 1px solid #c3e6cb;
                border-radius: 4px;
                padding: 8px 12px;
                margin: 10px 0;
                font-size: 12px;
                display: flex;
                align-items: center;
            `;
            storageStatus.innerHTML = `
                <span style="margin-right: 8px;">✅</span>
                <span>玩家故事已保存到本地存储 (ID: ${(localStorageId || '').toString().substring(0, 8)}...)</span>
            `;
            
            // 将确认信息添加到AI建议区域
            const aiSuggestionResult = document.getElementById('villainAiSuggestionResult');
            if (aiSuggestionResult) {
                // 移除之前的存储确认信息
                const existingConfirmation = aiSuggestionResult.querySelector('.storage-confirmation');
                if (existingConfirmation) {
                    existingConfirmation.remove();
                }
                aiSuggestionResult.appendChild(storageStatus);
                
                // 3秒后自动隐藏确认信息
                setTimeout(() => {
                    if (storageStatus.parentNode) {
                        storageStatus.remove();
                    }
                }, 3000);
            }
        }
    }
    
    handleWeaponAiSuggestionGenerated(data) {
        const { aiSuggestion, error, localStorageId, storageConfirmed } = data;
        console.log('武器AI建议生成结果（仅建议）:', data);
        
        const generateBtn = document.getElementById('generateWeaponAiSuggestion');
        if (generateBtn) {
            generateBtn.disabled = false;
            this.setTranslatedText(generateBtn, 'generateAiSuggestionButton', 'Generate AI Suggestion');
        }
        
        if (error) {
            alert(this.translate('alertGenerationFailedWithMessage', 'Generation failed: {message}', { message: error }));
            return;
        }
        
        // 显示AI建议
        if (aiSuggestion) {
            const weaponAiSuggestionText = document.getElementById('weaponAiSuggestionText');
            if (weaponAiSuggestionText) {
                weaponAiSuggestionText.textContent = aiSuggestion;
            }
            
            const weaponAiSuggestionResult = document.getElementById('weaponAiSuggestionResult');
            if (weaponAiSuggestionResult) {
                weaponAiSuggestionResult.classList.remove('hidden');
            }
            
            // 已移除中间按钮
        }
        
        // 显示存储确认信息
        if (storageConfirmed && localStorageId) {
            console.log('✅ 武器故事已成功保存到本地存储，存储ID:', localStorageId);
            
            // 在页面上显示存储确认提示
            const storageStatus = document.createElement('div');
            storageStatus.className = 'storage-confirmation';
            storageStatus.style.cssText = `
                background: #d4edda;
                color: #155724;
                border: 1px solid #c3e6cb;
                border-radius: 4px;
                padding: 8px 12px;
                margin: 10px 0;
                font-size: 12px;
                display: flex;
                align-items: center;
            `;
            storageStatus.innerHTML = `
                <span style="margin-right: 8px;">✅</span>
                <span>玩家故事已保存到本地存储 (ID: ${(localStorageId || '').toString().substring(0, 8)}...)</span>
            `;
            
            // 将确认信息添加到武器AI建议区域
            const weaponAiSuggestionResult = document.getElementById('weaponAiSuggestionResult');
            if (weaponAiSuggestionResult) {
                // 移除之前的存储确认信息
                const existingConfirmation = weaponAiSuggestionResult.querySelector('.storage-confirmation');
                if (existingConfirmation) {
                    existingConfirmation.remove();
                }
                weaponAiSuggestionResult.appendChild(storageStatus);
                
                // 3秒后自动隐藏确认信息
                setTimeout(() => {
                    if (storageStatus.parentNode) {
                        storageStatus.remove();
                    }
                }, 3000);
            }
        }
    }
    
    handleWeaponUpdate(data) {
        const { weaponData, updatedBy, story, playerId } = data;
        console.log('武器数据更新，更新者:', updatedBy, '当前玩家:', this.currentPlayer?.id);
        
        // 更新单个玩家的武器故事内容
        if (story !== undefined && playerId) {
            // 如果是当前玩家的更新，同时更新主文本框
            if (String(playerId) === String(this.currentPlayer?.id)) {
                const weaponStoryTextarea = document.getElementById('weaponStory');
                if (weaponStoryTextarea && weaponStoryTextarea.value !== story) {
                    weaponStoryTextarea.value = story;
                }
            }
            
            // 更新其他玩家显示区域
            const weaponStoryPlayerTextarea = document.getElementById(`weaponStoryPlayer${playerId}`);
            if (weaponStoryPlayerTextarea && weaponStoryPlayerTextarea.value !== story) {
                weaponStoryPlayerTextarea.value = story;
            }
        }
        
        // 更新武器故事内容（兼容旧格式）
        if (weaponData && weaponData.stories) {
            for (const [playerId, story] of Object.entries(weaponData.stories)) {
                // 如果是当前玩家的故事，更新主文本框
                if (String(playerId) === String(this.currentPlayer?.id)) {
                    const weaponStoryTextarea = document.getElementById('weaponStory');
                    if (weaponStoryTextarea && weaponStoryTextarea.value !== story) {
                        weaponStoryTextarea.value = story;
                    }
                }
                
                // 更新其他玩家显示区域
                const weaponStoryPlayerTextarea = document.getElementById(`weaponStoryPlayer${playerId}`);
                if (weaponStoryPlayerTextarea && weaponStoryPlayerTextarea.value !== story) {
                    weaponStoryPlayerTextarea.value = story;
                }
            }
        }
        
        // 更新武器图片
        if (weaponData && weaponData.image) {
            const weaponButton = document.getElementById('weapon');
            const weaponButtonImage = document.getElementById('weapon-image');
            if (weaponButton && weaponButtonImage) {
                let imageUrl = weaponData.image;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                } else {
                    imageUrl = null;
                }
                weaponButtonImage.style.backgroundImage = `url(${imageUrl})`;
                weaponButtonImage.style.backgroundSize = 'cover';
                weaponButtonImage.style.backgroundPosition = 'center';
                weaponButtonImage.style.backgroundRepeat = 'no-repeat';
                weaponButton.classList.add('has-image');
                console.log('已更新武器按钮背景图片:', imageUrl);
            }
            
            const weaponImage = document.getElementById('weaponImage');
            const weaponImagePlaceholder = document.getElementById('weaponImagePlaceholder');
            if (weaponImage && weaponImagePlaceholder) {
                // 检查是否是用户刚上传的图片，如果是则不覆盖显示
                if (weaponImage.dataset.userUploaded === 'true' && weaponImage.dataset.uploadTime) {
                    const uploadTime = parseInt(weaponImage.dataset.uploadTime);
                    const now = Date.now();
                    if (now - uploadTime < 30000) { // 30秒内
                        console.log('检测到用户刚上传的武器图片，不覆盖显示');
                        return;
                    }
                }
                
                let imageUrl = weaponData.image;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                } else {
                    imageUrl = null;
                }
                if (imageUrl) {
                    weaponImage.src = imageUrl;
                    weaponImage.style.display = 'block';
                    weaponImagePlaceholder.style.display = 'none';
                    // 清除用户上传标记
                    weaponImage.dataset.userUploaded = 'false';
                    console.log('已更新武器图片显示:', imageUrl);
                }
            }
        }
        
        // 更新生成的武器图片
        if (weaponData && weaponData.generatedImage) {
            const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
            if (weaponAiImagePreview) {
                let imageUrl = weaponData.generatedImage;
                if (typeof imageUrl === 'string') {
                    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('/images/') && !imageUrl.startsWith('http')) {
                        imageUrl = `/images/${imageUrl}`;
                    }
                    weaponAiImagePreview.innerHTML = `<img src="${imageUrl}" alt="${this.translate('weaponGeneratedImageAlt', 'Generated weapon image')}" style="max-width: 100%; height: auto;">`;
                }
            }
        }
    }
    
    handleAISuggestionGenerated(data) {
        const { playerId, aiSuggestion, selectedVillain, generatedImageUrl } = data;
        console.log('AI建议生成:', data);
        
        // 更新AI建议文本
        if (aiSuggestion) {
            const aiSuggestionText = document.getElementById('villainAiSuggestionText');
            if (aiSuggestionText) {
                aiSuggestionText.textContent = aiSuggestion;
            }
            
            const aiSuggestionResult = document.getElementById('villainAiSuggestionResult');
            if (aiSuggestionResult) {
                aiSuggestionResult.classList.remove('hidden');
            }
        }
        
        // 更新生成的图片
        if (generatedImageUrl) {
            const villainAiImagePreview = document.getElementById('villainAiImagePreview');
            if (villainAiImagePreview) {
                villainAiImagePreview.innerHTML = `<img src="${generatedImageUrl}" alt="${this.translate('villainGeneratedImageAlt', 'Generated villain image')}" style="max-width: 100%; height: auto;">`;
            }
            
            const villainGeneratedImage = document.getElementById('villainGeneratedImage');
            if (villainGeneratedImage) {
                villainGeneratedImage.classList.remove('hidden');
            }
        }
    }
    
    handleVillainImageConfirmed(data) {
        const { playerId, confirmedImage, closeAllVillainModals } = data;
        console.log('反派图片确认:', data);
        
        if (confirmedImage) {
            const villainButton = document.getElementById('villain');
            const villainButtonImage = document.getElementById('villain-image');
            if (villainButton && villainButtonImage) {
                // 应用到btn-image div
                villainButtonImage.style.backgroundImage = `url(${confirmedImage})`;
                villainButtonImage.style.backgroundSize = 'cover';
                villainButtonImage.style.backgroundPosition = 'center';
                villainButtonImage.style.backgroundRepeat = 'no-repeat';
                
                // 添加has-image类来改变按钮样式
                villainButton.classList.add('has-image');
                
                console.log('已从服务器同步反派按钮图像');
            }
            
            // 更新反派图片预览
            const villainImagePreview = document.getElementById('villainImagePreview');
            if (villainImagePreview) {
                villainImagePreview.innerHTML = `<img src="${confirmedImage}" alt="${translateText('villainGeneratedImageAlt', 'Villain image')}" style="max-width: 100%; height: auto;">`;
            }
        }
        
        // 如果需要关闭所有反派模态框
        if (closeAllVillainModals) {
            this.closeVillainModal();
        }
    }

    // 武器相关事件处理方法
    handleWeaponCompletion(data) {
        const { playerId, completed, allPlayersCompleted, completedPlayers } = data;
        console.log('武器完成状态更新:', data, '当前玩家:', this.currentPlayer?.id);
        
        // 更新指定玩家的完成状态
        if (playerId && completed) {
            // 如果是当前玩家，更新"我的武器故事"的完成状态
            if (String(playerId) === String(this.currentPlayer?.id)) {
                const myCompletionStatus = document.getElementById('myWeaponCompletionStatus');
                if (myCompletionStatus) {
                    myCompletionStatus.classList.remove('hidden');
                }
                
                // 更新完成按钮状态
                const completeBtn = document.getElementById('completeWeaponCreation');
                if (completeBtn) {
                    this.setTranslatedText(completeBtn, 'completeCreationButton', 'Content Creation Complete');
                    completeBtn.disabled = true;
                    completeBtn.style.backgroundColor = '#28a745';
                }
            } else {
                // 更新其他玩家的完成状态
                const completionStatus = document.getElementById(`player${playerId}WeaponCompletionStatus`);
                if (completionStatus) {
                    completionStatus.classList.remove('hidden');
                }
            }
        }
        
        // 如果所有玩家都完成了，显示生成图片按钮
        if (allPlayersCompleted) {
            const allPlayersCompleteSection = document.getElementById('allPlayersCompleteWeaponSection');
            if (allPlayersCompleteSection) {
                allPlayersCompleteSection.classList.remove('hidden');
            }
        }
    }

    handleWeaponSuggestionGenerated(data) {
        const { playerId, aiSuggestion, selectedWeapon, generatedImageUrl } = data;
        console.log('武器AI建议生成:', data);
        
        // 更新AI建议文本
        if (aiSuggestion) {
            const weaponAiSuggestionText = document.getElementById('weaponAiSuggestionText');
            if (weaponAiSuggestionText) {
                weaponAiSuggestionText.textContent = aiSuggestion;
            }
            
            const weaponAiSuggestionResult = document.getElementById('weaponAiSuggestionResult');
            if (weaponAiSuggestionResult) {
                weaponAiSuggestionResult.classList.remove('hidden');
            }
        }
        
        // 更新生成的武器图片
        if (generatedImageUrl) {
            const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
            if (weaponAiImagePreview) {
                weaponAiImagePreview.innerHTML = `<img src="${generatedImageUrl}" alt="${this.translate('weaponGeneratedImageAlt', 'Generated weapon image')}" style="max-width: 100%; height: auto;">`;
            }
            
            const weaponGeneratedImage = document.getElementById('weaponGeneratedImage');
            if (weaponGeneratedImage) {
                weaponGeneratedImage.classList.remove('hidden');
            }
        }
    }

    handleWeaponImageConfirmed(data) {
        const { playerId, confirmedImage, closeAllWeaponModals } = data;
        console.log('武器图片确认:', data);
        
        if (confirmedImage) {
            const weaponButton = document.getElementById('weapon');
            if (weaponButton) {
                weaponButton.style.backgroundImage = `url(${confirmedImage})`;
                weaponButton.style.backgroundSize = 'cover';
                weaponButton.style.backgroundPosition = 'center';
                weaponButton.style.backgroundRepeat = 'no-repeat';
            }
            
            // 更新武器图片预览
            const weaponImagePreview = document.getElementById('weaponImagePreview');
            if (weaponImagePreview) {
                weaponImagePreview.innerHTML = `<img src="${confirmedImage}" alt="${translateText('weaponGeneratedImageAlt', 'Weapon image')}" style="max-width: 100%; height: auto;">`;
            }
        }
        
        // 如果需要关闭所有武器模态框
        if (closeAllWeaponModals) {
            this.closeWeaponModal();
        }
    }

    // 武器模态框相关方法
    openWeaponModal() {
        const canEdit = this.canEditWeapon();
        
        const modal = document.getElementById('weaponModal');
        if (modal) {
            modal.classList.remove('hidden');
            
            // 设置查看模式或编辑模式
            this.setWeaponModalMode(canEdit);
            
            // 只有可编辑时才设置事件监听器
            if (canEdit) {
                setTimeout(() => {
                    this.setupWeaponStoryListeners();
                }, 100);
            }
        }
    }

    closeWeaponModal() {
        const modal = document.getElementById('weaponModal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    // 设置武器模态框的查看/编辑模式
    setWeaponModalMode(canEdit) {
        const modal = document.getElementById('weaponModal');
        if (!modal) return;

        // 获取故事文本框
        const storyTextarea = modal.querySelector('#weaponStory');
        if (storyTextarea) {
            storyTextarea.readOnly = !canEdit;
            storyTextarea.style.backgroundColor = canEdit ? '' : '#f5f5f5';
            storyTextarea.style.cursor = canEdit ? 'text' : 'default';
        }

        // 获取所有编辑相关的按钮
        const editButtons = modal.querySelectorAll('.btn:not(.close-btn)');
        editButtons.forEach(btn => {
            if (!canEdit) {
                btn.disabled = true;
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
            } else {
                btn.disabled = false;
                btn.style.opacity = '';
                btn.style.cursor = '';
            }
        });

        // 获取文件上传输入框
        const fileInputs = modal.querySelectorAll('input[type="file"]');
        fileInputs.forEach(input => {
            input.disabled = !canEdit;
        });

        // 添加模式提示
        this.addModeIndicator(modal, canEdit, 'weapon');
    }

    // 设置武器故事监听器
    setupWeaponStoryListeners() {
        // 设置主武器故事文本框监听器
        const weaponStoryTextarea = document.getElementById('weaponStory');
        if (weaponStoryTextarea) {
            // 移除之前的监听器
            weaponStoryTextarea.removeEventListener('input', this.weaponStoryHandler);
            
            // 创建新的处理器
            this.weaponStoryHandler = (e) => {
                const story = e.target.value;
                const playerId = this.currentPlayer?.id;
                
                if (playerId && this.socket && this.isConnected) {
                    this.socket.emit('weapon-update', {
                        roomId: this.roomId,
                        playerId: playerId,
                        story: story
                    });
                }
            };
            
            // 添加新的监听器
            weaponStoryTextarea.addEventListener('input', this.weaponStoryHandler);
        }
        
        // 设置其他玩家武器故事文本框监听器（用于多人协作编辑）
        for (let i = 1; i <= 3; i++) {
            const weaponStoryPlayerTextarea = document.getElementById(`weaponStoryPlayer${i}`);
            if (weaponStoryPlayerTextarea) {
                // 移除之前的监听器
                weaponStoryPlayerTextarea.removeEventListener('input', this[`weaponStoryPlayer${i}Handler`]);
                
                // 创建新的处理器
                this[`weaponStoryPlayer${i}Handler`] = (e) => {
                    if (this.socket && this.isConnected) {
                        this.socket.emit('weapon-update', {
                            roomId: this.roomId,
                            playerId: i,
                            story: e.target.value
                        });
                    }
                };
                
                // 添加新的监听器
                weaponStoryPlayerTextarea.addEventListener('input', this[`weaponStoryPlayer${i}Handler`]);
            }
        }
    }

    // 武器AI图片确认
    confirmWeaponAIImage() {
        const weaponAiImagePreview = document.getElementById('weaponAiImagePreview');
        
        if (weaponAiImagePreview) {
            const img = weaponAiImagePreview.querySelector('img');
            if (img) {
                console.log('已确认使用武器AI生成图像:', img.src);
                
                // 发送图像确认到服务器
                if (this.socket && this.isConnected && this.currentPlayer) {
                    this.socket.emit('weapon-image-confirmed', {
                        roomId: this.roomId,
                        playerId: this.currentPlayer.id,
                        confirmedImage: img.src
                    });
                }
                
                // 隐藏生成结果
                const weaponGeneratedImage = document.getElementById('weaponGeneratedImage');
                if (weaponGeneratedImage) {
                    weaponGeneratedImage.classList.add('hidden');
                }
                
                // 关闭武器模态框
                this.closeWeaponModal();
            }
        }
    }

    // 武器图片重新生成
    regenerateWeaponImage() {
        console.log('重新生成武器图片');
        
        if (this.socket && this.isConnected && this.currentPlayer) {
            this.socket.emit('generate-weapon-suggestion', {
                roomId: this.roomId,
                playerId: this.currentPlayer.id
            });
        }
    }

    // 完成武器创作
    completeWeaponCreation() {
        console.log('完成武器创作');
        
        if (this.socket && this.isConnected && this.currentPlayer) {
            // 获取当前武器故事内容
            const weaponStoryElement = document.getElementById('weaponStory');
            const currentStory = weaponStoryElement ? weaponStoryElement.value : '';
            
            this.socket.emit('weapon-completion', {
                roomId: this.roomId,
                playerId: this.currentPlayer.id,
                completed: true,
                story: currentStory
            });
        }
    }
    
    // 设置故事建议功能监听器
    setupStorySuggestionListeners() {
        // 生成故事建议按钮
        const generateStorySuggestionBtn = document.getElementById('generateStorySuggestionBtn');
        if (generateStorySuggestionBtn) {
            generateStorySuggestionBtn.addEventListener('click', () => this.openStorySuggestionModal());
        }
        
        // 重新生成建议按钮
        const regenerateSuggestionBtn = document.getElementById('regenerateSuggestion');
        if (regenerateSuggestionBtn) {
            regenerateSuggestionBtn.addEventListener('click', () => this.generateStorySuggestion());
        }
        
        // 应用建议到共同编辑区按钮
        const applySuggestionBtn = document.getElementById('applySuggestion');
        if (applySuggestionBtn) {
            applySuggestionBtn.addEventListener('click', () => this.applySuggestionToSharedText());
        }
    }
    
    // 打开故事建议模态框
    openStorySuggestionModal() {
        const modal = document.getElementById('storySuggestionModal');
        if (modal) {
            modal.classList.remove('hidden');
            this.generateStorySuggestion();
        }
    }
    
    // 生成故事建议
    generateStorySuggestion() {
        console.log('生成故事建议');
        
        // 显示加载状态
        const loadingDiv = document.getElementById('suggestionLoading');
        const resultDiv = document.getElementById('suggestionResult');
        
        if (loadingDiv) loadingDiv.classList.remove('hidden');
        if (resultDiv) resultDiv.classList.add('hidden');
        
        // 收集所有故事内容
        const allContent = this.collectAllStoryContent();
        
        // 显示当前内容概览
        this.displayContentSummary(allContent);
        
        // 构建AI prompt
        const prompt = this.buildStorySuggestionPrompt(allContent);
        
        // 调用AI服务生成建议
        if (window.aiService && window.aiService.generateText) {
            window.aiService.generateText(prompt, {
                systemPrompt: 'You are a story director. Strictly follow the hero/villain/weapon story content provided by the user for analysis and integration. Only output concise and actionable story progression suggestions. Do not fabricate settings that do not exist. Always respond in the same language as the user input.',
                maxTokens: 800,
                temperature: 0.7,
                context: 'story-suggestion'
            })
                .then(suggestion => {
                    this.displayStorySuggestion(suggestion);
                })
                .catch(error => {
                    console.error('生成故事建议失败:', error);
                    this.displayStorySuggestion('Sorry, AI service is temporarily unavailable. Please try again later.');
                });
        }
    }
    
    // 收集所有故事内容
    collectAllStoryContent() {
        const content = {
            heroes: [],
            villains: [],
            weapons: [],
            sharedText: ''
        };
        
        // 收集英雄故事 - 从英雄创作模态框和旧版英雄模态框
        for (let i = 1; i <= 3; i++) {
            // 尝试从旧版英雄模态框获取
            let heroStory = document.getElementById(`heroStory${i}`);
            if (heroStory && heroStory.value.trim()) {
                content.heroes.push({
                    number: i,
                    story: heroStory.value.trim()
                });
            }
        }
        
        // 如果当前在英雄创作模态框中，也收集其内容
        const heroStoryEditor = document.getElementById('heroStoryEditor');
        if (heroStoryEditor && heroStoryEditor.value.trim() && this.currentHero) {
            // 检查是否已经添加过这个英雄的故事
            const existingHero = content.heroes.find(h => h.number === this.currentHero);
            if (!existingHero) {
                content.heroes.push({
                    number: this.currentHero,
                    story: heroStoryEditor.value.trim()
                });
            } else {
                // 更新现有英雄的故事（使用最新的）
                existingHero.story = heroStoryEditor.value.trim();
            }
        }
        
        // 收集反派故事
        // 主反派故事
        const villainStory = document.getElementById('villainStory');
        if (villainStory && villainStory.value.trim()) {
            content.villains.push({
                player: 'main',
                story: villainStory.value.trim()
            });
        }
        
        // 其他玩家的反派故事
        for (let i = 1; i <= 3; i++) {
            const villainStoryPlayer = document.getElementById(`villainStoryPlayer${i}`);
            if (villainStoryPlayer && villainStoryPlayer.value.trim()) {
                content.villains.push({
                    player: i,
                    story: villainStoryPlayer.value.trim()
                });
            }
        }
        
        // 收集武器故事
        // 主武器故事
        const weaponStory = document.getElementById('weaponStory');
        if (weaponStory && weaponStory.value.trim()) {
            content.weapons.push({
                player: 'main',
                story: weaponStory.value.trim()
            });
        }
        
        // 其他玩家的武器故事
        for (let i = 1; i <= 3; i++) {
            const weaponStoryPlayer = document.getElementById(`weaponStoryPlayer${i}`);
            if (weaponStoryPlayer && weaponStoryPlayer.value.trim()) {
                content.weapons.push({
                    player: i,
                    story: weaponStoryPlayer.value.trim()
                });
            }
        }
        
        // 收集共同编辑区内容
        const sharedText = document.getElementById('sharedText');
        if (sharedText && sharedText.value.trim()) {
            content.sharedText = sharedText.value.trim();
        }
        
        return content;
    }
    
    // Build AI prompt for story suggestions
    buildStorySuggestionPrompt(content) {
        let prompt = 'Based on the current ';

        // Add hero stories
        if (content.heroes.length > 0) {
            prompt += '[Hero Stories]';
            content.heroes.forEach(hero => {
                prompt += `\nHero ${hero.number}: ${hero.story}`;
            });
        }

        // Add villain stories
        if (content.villains.length > 0) {
            prompt += '[Villain Stories]';
            content.villains.forEach(villain => {
                prompt += `\nPlayer ${villain.player}'s villain: ${villain.story}`;
            });
        }

        // Add weapon stories
        if (content.weapons.length > 0) {
            prompt += '[Weapons]';
            content.weapons.forEach(weapon => {
                prompt += `\nPlayer ${weapon.player}'s weapon: ${weapon.story}`;
            });
        }

        // Add shared editing content
        if (content.sharedText) {
            prompt += `\n[Shared Editing Content]\n${content.sharedText}`;
        }

        prompt += '\n\nplease write some story suggestions. Always respond in the same language as the user input.';

        return prompt;
    }

    // Display content summary
    displayContentSummary(content) {
        const summaryDiv = document.getElementById('contentSummary');
        if (!summaryDiv) return;

        let summary = '';

        if (content.heroes.length > 0) {
            summary += `<strong>Hero Stories (${content.heroes.length}):</strong><br>`;
            content.heroes.forEach(hero => {
                const preview = hero.story.length > 50 ? hero.story.substring(0, 50) + '...' : hero.story;
                summary += `• Hero ${hero.number}: ${preview}<br>`;
            });
            summary += '<br>';
        }

        if (content.villains.length > 0) {
            summary += `<strong>Villain Stories (${content.villains.length}):</strong><br>`;
            content.villains.forEach(villain => {
                const preview = villain.story.length > 50 ? villain.story.substring(0, 50) + '...' : villain.story;
                summary += `• Player ${villain.player}: ${preview}<br>`;
            });
            summary += '<br>';
        }

        if (content.weapons.length > 0) {
            summary += `<strong>Weapon Stories (${content.weapons.length}):</strong><br>`;
            content.weapons.forEach(weapon => {
                const preview = weapon.story.length > 50 ? weapon.story.substring(0, 50) + '...' : weapon.story;
                summary += `• Player ${weapon.player}: ${preview}<br>`;
            });
            summary += '<br>';
        }

        if (content.sharedText) {
            const preview = content.sharedText.length > 100 ? content.sharedText.substring(0, 100) + '...' : content.sharedText;
            summary += `<strong>Shared Editing Content:</strong><br>${preview}<br>`;
        }
        
        if (!summary) {
            summary = 'No story content yet. Start by creating some hero, villain, or weapon stories.';
        }
        
        summaryDiv.innerHTML = summary;
    }
    
    // 显示故事建议
    displayStorySuggestion(suggestion) {
        const loadingDiv = document.getElementById('suggestionLoading');
        const resultDiv = document.getElementById('suggestionResult');
        const suggestionTextDiv = document.getElementById('aiSuggestionText');
        
        if (loadingDiv) loadingDiv.classList.add('hidden');
        if (resultDiv) resultDiv.classList.remove('hidden');
        if (suggestionTextDiv) suggestionTextDiv.textContent = suggestion;
        
        // 保存当前建议，用于应用到共同编辑区
        this.currentSuggestion = suggestion;
    }
    
    // 应用建议到共同编辑区
    applySuggestionToSharedText() {
        if (!this.currentSuggestion) return;
        
        const sharedText = document.getElementById('sharedText');
        if (sharedText) {
            const currentText = sharedText.value;
            const newText = currentText ? currentText + '\n\n--- AI Story Suggestion ---\n' + this.currentSuggestion : this.currentSuggestion;
            sharedText.value = newText;
            
            // 触发input事件，同步到其他玩家
            const event = new Event('input', { bubbles: true });
            sharedText.dispatchEvent(event);
            
            // 关闭模态框
            closeStorySuggestionModal();
        }
    }

    // 统一获取当前玩家ID（兼容数字或对象结构）
    getCurrentPlayerId() {
        if (this.currentPlayer && typeof this.currentPlayer === 'object') {
            return this.currentPlayer.id;
        }
        return this.currentPlayer;
    }
}

// 全局函数 - HTML中onclick调用的函数
function translateText(key, fallback) {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
        return window.i18n.t(key, fallback);
    }
    return fallback;
}

function triggerFileUpload() {
    const heroFileInput = document.getElementById('heroFileInput');
    if (heroFileInput) {
        heroFileInput.click();
    }
}

function takeHeroPhoto() {
    alert(translateText('alertCameraPermission', 'Camera access is required. Please use the upload feature.'));
}

function uploadVillainFromGallery() {
    console.log('点击反派上传按钮');
    const villainFileInput = document.getElementById('villainFileInput');
    if (villainFileInput) {
        console.log('找到villainFileInput元素，触发点击');
        villainFileInput.click();
    } else {
        console.error('未找到villainFileInput元素');
    }
}

function takeVillainPhoto() {
    alert(translateText('alertCameraPermission', 'Camera access is required. Please use the upload feature.'));
}

function uploadWeaponFromGallery() {
    const weaponFileInput = document.getElementById('weaponFileInput');
    if (weaponFileInput) {
        weaponFileInput.click();
    }
}

function takeWeaponPhoto() {
    alert(translateText('alertCameraPermission', 'Camera access is required. Please use the upload feature.'));
}

// 模态框关闭函数
function closeHeroCreationModal() {
    const modal = document.getElementById('heroCreationModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

function closeHeroModal(heroNumber) {
    const modal = document.getElementById(`heroModal${heroNumber}`);
    if (modal) {
        modal.classList.add('hidden');
    }
}

function closeVillainModal() {
    const modal = document.getElementById('villainModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

function closeWeaponModal() {
    const modal = document.getElementById('weaponModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

function closeStorySuggestionModal() {
    const modal = document.getElementById('storySuggestionModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}

function switchHero(heroNumber) {
    if (window.game) {
        window.game.switchHero(heroNumber);
    }
}

// 页面加载完成后初始化游戏
document.addEventListener('DOMContentLoaded', () => {
    console.log('页面加载完成，初始化游戏...');
    window.game = new CollaborativeGame();
});

// 全局错误处理
window.addEventListener('error', (event) => {
    console.error('全局错误:', event.error);
});

// Socket.IO 错误处理
window.addEventListener('unhandledrejection', (event) => {
    console.error('未处理的Promise拒绝:', event.reason);
});
