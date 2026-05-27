// AI服务模块 - 处理图像生成和文本生成
class AIService {
    constructor() {
        // 默认配置，将通过 configure 方法覆盖
        this.baseURL = '';
        this.apiKey = '';
        
        // 请求控制：默认超时与重试次数（可被 configure 覆盖）
        this.requestTimeoutMs = 240000; // 240s 总体超时（图像生成需要更长时间）
        this.connectRetries = 3;        // 连接失败/超时重试次数

        // Node 环境下的 undici Agent（可配置连接超时）
        this.dispatcher = null;
        if (typeof window === 'undefined') {
            try {
                const { Agent } = require('undici');
                this.dispatcher = new Agent({
                    connect: { timeout: this.requestTimeoutMs },
                    headersTimeout: this.requestTimeoutMs + 60000,
                    bodyTimeout: this.requestTimeoutMs + 60000
                });
            } catch (_) {}
        }
        
        console.log('AI服务已配置');
    }

    // 统一带重试的 fetch 封装（处理 connect timeout / 网络失败）
    async fetchWithRetry(url, options = {}, retries = this.connectRetries, backoffMs = 1500) {
        let lastErr;
        for (let attempt = 1; attempt <= retries; attempt++) {
            try {
                const res = await fetch(url, options);
                return res;
            } catch (err) {
                lastErr = err;
                const msg = String(err?.message || err);
                const lowerMsg = msg.toLowerCase();
                const code = err?.code || err?.cause?.code;
                const isConnectIssue = lowerMsg.includes('failed to fetch')
                    || lowerMsg.includes('networkerror')
                    || lowerMsg.includes('net::err_connection_closed')
                    || lowerMsg.includes('fetch failed')
                    || msg.includes('UND_ERR_CONNECT_TIMEOUT')
                    || msg.includes('ENOTFOUND')
                    || msg.includes('ECONNREFUSED')
                    || code === 'UND_ERR_CONNECT_TIMEOUT';
                if (attempt < retries && isConnectIssue) {
                    const wait = backoffMs * attempt;
                    console.warn(`请求失败（第${attempt}次）：${msg}，${wait}ms后重试...`);
                    await new Promise(r => setTimeout(r, wait));
                    continue;
                }
                throw err;
            }
        }
        throw lastErr;
    }

    /**
     * 生成图像 - 使用 Chat /v1/chat/completions 生图
     * @param {string} userInput - 玩家输入的描述
     * @param {string} subjectType - hero / villain / weapon
     * @param {string} aspectRatio - 图像比例，默认1:1
     * @returns {Promise<string>} 图像URL或dataURL
     */
    async generateImage(userInput, subjectType = 'hero', aspectRatio = '1:1') {
        try {
            const finalPrompt = this.buildImagePrompt(userInput, subjectType, aspectRatio);

            console.log('使用 Chat 接口生成图片:', finalPrompt.substring(0, 80) + '...');
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => {
                console.log('图像生成请求超时，正在中止请求...');
                controller.abort();
            }, this.requestTimeoutMs);
            
            // 按照 image-chat-nodejs.md 的规范，调用 /v1/chat/completions
            const response = await this.fetchWithRetry(`${this.baseURL}/v1/chat/completions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    model: 'gpt-4o-image', // 支持生图的聊天模型
                    stream: false,
                    messages: [
                        { role: 'user', content: finalPrompt }
                    ],
                    temperature: 0.7
                }),
                signal: controller.signal,
                dispatcher: this.dispatcher || undefined
            });
            
            clearTimeout(timeoutId);

            if (!response.ok) {
                const text = await response.text().catch(() => '');
                throw new Error(`API request failed: ${response.status} ${response.statusText} ${text}`);
            }

            const data = await response.json();
            console.log('图像生成(Chat)API响应成功:', data);
            
            // 解析返回，兼容多种格式（文本中URL / data[0].url / data[0].b64_json / 自定义字段）
            const parsed = this.extractImageFromResponse(data);
            if (parsed) {
                if (parsed.type === 'url') {
                    console.log('解析到图片URL:', String(parsed.value).substring(0, 120) + '...');
                    return parsed.value;
                }
                if (parsed.type === 'b64') {
                    console.log('解析到base64图片');
                    return parsed.value;
                }
            }

            console.error('未能从响应中解析出图片地址/数据:', data);
            throw new Error('No image result found in API response');

        } catch (error) {
            console.error('AI image generation failed:', error);

            // Provide more detailed error information
            if (error.name === 'AbortError' || String(error.message).includes('aborted')) {
                const timeoutSeconds = Math.round(this.requestTimeoutMs / 1000);
                throw new Error(`Image generation request timed out (${timeoutSeconds}s), please retry later. Image generation usually takes a while, please be patient.`);
            } else if (String(error.message || '').includes('fetch failed') || String(error.message || '').includes('ENOTFOUND')) {
                throw new Error('Network connection failed, please check your network and retry');
            } else if (String(error.message || '').includes('401')) {
                throw new Error('Invalid API key, please check the configuration');
            } else if (String(error.message || '').includes('429')) {
                throw new Error('API request rate too high, please retry later');
            } else if (String(error.message || '').includes('500')) {
                throw new Error('API server error, please retry later');
            } else if (String(error.message || '').includes('timeout')) {
                throw new Error('Request timed out, image generation takes a while, please retry later');
            }
            
            throw error;
        }
    }

    /**
     * 生成文本 - 通用文本生成方法
     * @param {string} prompt - 文本提示词
     * @param {object} options - 生成选项
     * @returns {Promise<string>} 生成的文本
     */
    async generateText(prompt, options = {}) {
        const {
            maxTokens = 500,
            temperature = 0.7,
            context = 'general',
            systemPrompt = 'You are a professional story creation assistant. Generate helpful suggestions based on the information provided by the user. Always respond in the same language as the user input.'
        } = options;

        try {
            console.log('开始调用AI文本生成API...');
            console.log('API URL:', `${this.baseURL}/v1/chat/completions`);
            console.log('API Key前缀:', this.apiKey.substring(0, 10) + '...');
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => {
                console.log('文本生成请求超时，正在中止请求...');
                controller.abort();
            }, this.requestTimeoutMs);
            const response = await this.fetchWithRetry(`${this.baseURL}/v1/chat/completions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    model: 'gpt-4',
                    messages: [
                        {
                            role: 'system',
                            content: systemPrompt
                        },
                        {
                            role: 'user',
                            content: prompt
                        }
                    ],
                    max_tokens: maxTokens,
                    temperature: temperature
                }),
                signal: controller.signal,
                dispatcher: this.dispatcher || undefined
            });
            
            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`API request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            console.log('文本生成API响应:', data);
            
            if (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) {
                return data.choices[0].message.content;
            } else if (data.output && data.output[0] && data.output[0].content && data.output[0].content[0]) {
                return data.output[0].content[0].text;
            } else if (data.text) {
                return data.text;
            } else {
                console.error('未知的API响应格式:', data);
                throw new Error('Invalid API response format');
            }
            
        } catch (error) {
            console.error('文本生成失败:', error);
            // 删除本地模拟降级，直接抛出错误
            throw error;
        }
    }

    /**
     * 生成文本建议 - 使用GPT API
     * @param {string} context - 上下文信息
     * @param {string} type - 建议类型 (hero, villain, weapon)
     * @returns {Promise<string>} 生成的建议文本
     */
    async generateTextSuggestion(context, type = 'hero') {
        // 强制真实API调用，不再返回本地模拟

        try {
            const systemPrompt = this.getSystemPrompt(type);
            
            // 直接使用responses API
            const controller = new AbortController();
            const timeoutId = setTimeout(() => {
                console.log('文本生成请求超时，正在中止请求...');
                controller.abort();
            }, this.requestTimeoutMs);
            
            const response = await this.fetchWithRetry(`${this.baseURL}/v1/chat/completions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    model: 'gpt-4',
                    messages: [
                        {
                            role: 'system',
                            content: systemPrompt
                        },
                        {
                            role: 'user',
                            content: context
                        }
                    ],
                    max_tokens: 1000,
                    temperature: 0.7
                }),
                signal: controller.signal,
                dispatcher: this.dispatcher || undefined
            });
            
            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`Responses API request failed: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            console.log('文本生成API响应:', data);
            
            // 根据API响应格式提取文本
            if (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) {
                return data.choices[0].message.content;
            } else if (data.output && data.output[0] && data.output[0].content && data.output[0].content[0]) {
                return data.output[0].content[0].text;
            } else if (data.text) {
                return data.text;
            } else {
                console.error('未知的API响应格式:', data);
                throw new Error('Invalid API response format');
            }
            
        } catch (error) {
            console.error('文本生成失败:', error);
            // 删除本地模拟降级，直接抛出错误
            throw error;
        }
    }

    buildImagePrompt(userInput, subjectType, aspectRatio) {
        const type = (subjectType || 'hero').toLowerCase();
        const subject = type === 'villain' ? 'villain' : type === 'weapon' ? 'weapon' : 'hero';
        const input = (userInput || '').trim();
        const description = input ? ` ${input}` : '';
        const ratio = aspectRatio || '1:1';

        return `Please generate an image of the ${subject}${description} based on the elements and visual style of the cards. The image should use an aspect ratio of ${ratio}.`;
    }

    // 从响应中提取图片（URL 或 base64），兼容多种返回格式
    extractImageFromResponse(data) {
        try {
            // 1) 从聊天文本尝试提取 URL
            const content = data?.choices?.[0]?.message?.content || '';
            const urlInContent = content.match(/https?:\/\/\S+/)?.[0]?.replace(/[)\]]+$/, '');
            if (urlInContent) return { type: 'url', value: urlInContent };

            // 2) 常见图像API格式
            const d = data?.data?.[0];
            if (d?.url)      return { type: 'url', value: d.url };
            if (d?.b64_json) return { type: 'b64', value: `data:image/png;base64,${d.b64_json}` };

            // 3) 其他自定义字段
            if (data?.url)       return { type: 'url', value: data.url };
            if (data?.image_url) return { type: 'url', value: data.image_url };
        } catch (_) {}
        return null;
    }

    /**
     * 获取系统提示词
     */
    getSystemPrompt(type) {
        const prompts = {
            hero: 'You are a professional story creation assistant specialized in helping create hero characters. Based on the hero story provided by the user, give professional suggestions and improvement ideas, including character background, ability design, personality traits, and other aspects. Always respond in the same language as the user input.',
            villain: 'You are a professional story creation assistant. Based on the [Hero Stories] written by all players and the [Villain Stories] written by all players, select a villain you think is most suitable and provide corresponding story writing suggestions, such as explaining why this villain fits and what kind of story this villain can develop with the heroes. Always respond in the same language as the user input.',
            weapon: 'You are a professional story creation assistant. Based on the [Hero Stories] written by all players, the AI-selected [Villain Story], and the [Weapon Stories] written by all players, select a weapon you think is most suitable and provide corresponding story writing suggestions, such as explaining why this weapon fits and what kind of story this weapon can enable. Always respond in the same language as the user input.'
        };

        return prompts[type] || prompts.hero;
    }

    // 已移除所有模拟相关代码

    /**
     * 配置API密钥和基础URL
     */
    configure(baseURL, apiKey, options = {}) {
        if (!baseURL || !apiKey || apiKey === 'YOUR_API_KEY') {
            console.error('AI服务配置无效：请正确设置 BASE_URL 与 API_KEY');
            return;
        }
        this.baseURL = baseURL.replace(/\/$/, '');
        this.apiKey = apiKey;
        if (options && typeof options === 'object') {
            if (options.requestTimeoutMs) this.requestTimeoutMs = options.requestTimeoutMs;
            if (options.connectRetries) this.connectRetries = options.connectRetries;
        }
        
        // 重新配置 undici Agent
        if (typeof window === 'undefined') {
            try {
                const { Agent } = require('undici');
                const connectTimeout = (options && options.connectTimeoutMs) || this.requestTimeoutMs;
                const headersTimeout = this.requestTimeoutMs + 60000;
                const bodyTimeout = this.requestTimeoutMs + 60000;
                this.dispatcher = new Agent({ 
                    connect: { timeout: connectTimeout },
                    headersTimeout,
                    bodyTimeout
                });
            } catch (err) {
                console.warn('无法配置 undici Agent:', err.message);
            }
        }
        console.log('AI服务配置更新: 真实API', { baseURL: this.baseURL, timeout: this.requestTimeoutMs });
    }

    /**
     * 检查服务状态
     */
    getStatus() {
        return {
            baseURL: this.baseURL,
            hasApiKey: !!this.apiKey && this.apiKey !== 'YOUR_API_KEY'
        };
    }
}

// 创建全局AI服务实例（仅在浏览器环境中）
if (typeof window !== 'undefined') {
    window.aiService = new AIService();
}

// 导出供Node.js环境使用
if (typeof module !== 'undefined' && module.exports) {
    module.exports = AIService;
}
