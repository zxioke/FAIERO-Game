// AI service configuration
//
// SETUP:
//   1. Copy .env.example to .env and fill in your API key
//   2. In Node.js (server side): the values below are read from process.env
//   3. In the browser: see public-config.example.js for client-side injection.
//      Do NOT commit a client config file containing a real API key.

const FALLBACK_BASE_URL = 'https://api.openai.com';

const AI_CONFIG = {
    // API base URL — your OpenAI-compatible endpoint
    BASE_URL: (typeof process !== 'undefined' && process.env && process.env.AI_BASE_URL)
        || (typeof window !== 'undefined' && window.AI_BASE_URL)
        || FALLBACK_BASE_URL,

    // API key — never commit a real key. Use environment variables.
    API_KEY: (typeof process !== 'undefined' && process.env && process.env.AI_API_KEY)
        || (typeof window !== 'undefined' && window.AI_API_KEY)
        || 'your-api-key-here',

    // Model configuration
    MODELS: {
        // Image generation model — chat-style image model called via /v1/chat/completions
        IMAGE_MODEL: 'gpt-4o-image',

        // Text generation model
        TEXT_MODEL: 'gpt-4',
    },

    // Default parameters
    DEFAULTS: {
        // Default image generation parameters
        IMAGE: {
            aspect_ratio: '1:1',
            style: 'fantasy'
        },

        // Default text generation parameters
        TEXT: {
            max_tokens: 1000,
            temperature: 0.7
        }
    }
};

const CONFIG_HELP = {
    setup: `
AI Service Configuration

1. Obtain an API key:
   - Sign up with an OpenAI-compatible AI provider
   - Generate an API key
   - Make sure your account has sufficient quota

2. Configure:
   - Server side: set AI_BASE_URL and AI_API_KEY in a .env file
   - Client side: define window.AI_BASE_URL and window.AI_API_KEY before this script loads

3. Test:
   - Restart the server (npm start)
   - Refresh the browser
   - Trigger an image or text generation; check the browser console

Note: image generation uses the Chat endpoint (/v1/chat/completions) with model gpt-4o-image.
    `,

    examples: {
        openai: {
            BASE_URL: 'https://api.openai.com',
            API_KEY: 'sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
        },

        custom_proxy: {
            BASE_URL: 'https://your-proxy-domain.com',
            API_KEY: 'your-api-key-here'
        }
    }
};

// Auto-configure when running in the browser and aiService is loaded
if (typeof window !== 'undefined' && window.aiService) {
    try {
        window.aiService.configure(AI_CONFIG.BASE_URL, AI_CONFIG.API_KEY, {
            requestTimeoutMs: 240000, // image generation can be slow
            connectRetries: 3
        });

        const status = window.aiService.getStatus();
        console.log('AI service status:', status);
        if (AI_CONFIG.API_KEY === 'your-api-key-here') {
            console.warn('AI service is using a placeholder API key. Set AI_API_KEY before using AI features.');
        } else {
            console.log('AI service configured');
        }
    } catch (error) {
        console.error('Failed to configure AI service:', error);
    }
}

// Export for Node.js / server-side usage
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AI_CONFIG, CONFIG_HELP };
}
