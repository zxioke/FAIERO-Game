(function () {
    const translations = {
        en: {
            roomSelectionTitle: 'F(AI)ero',
            languageLabel: 'Language:',
            langEnglish: 'EN',
            langChinese: '中文',
            roomFormTitle: 'Select Player and Enter Room',
            selectPlayerLabel: 'Select Player:',
            playerOption1: 'Player 1',
            playerOption2: 'Player 2',
            playerOption3: 'Player 3',
            roomNumberLabel: 'Room Number:',
            roomNumberPlaceholder: 'Enter room number',
            enterRoomButton: 'Enter Room',
            mainHeader: 'Game',
            currentPlayerLabel: 'Player:',
            currentRoomLabel: 'Room:',
            quitRoomButton: 'Quit Room',
            heroButton1: 'Hero 1',
            heroButton2: 'Hero 2',
            heroButton3: 'Hero 3',
            villainButton: 'Villain',
            weaponButton: 'Weapon',
            sharedDraftTitle: 'Draft',
            sharedTextPlaceholder: 'Please write your story...',
            storySuggestionButton: 'AI suggestion',
            heroCreationTitle: 'Hero Story Workshop',
            heroSelectorTitle: 'Select Hero',
            heroTab1: 'Hero 1',
            heroTab2: 'Hero 2',
            heroTab3: 'Hero 3',
            noImagePlaceholder: 'No image yet',
            statusIncomplete: 'Incomplete',
            heroStoryTitle: 'Hero Story',
            wordCountLabel: '0 words',
            heroStoryPlaceholder: 'Write your hero story here...\n\nDescribe their background, abilities, personality, and legendary experiences.',
            heroImageTitle: 'Hero Portrait',
            uploadImageTitle: 'Upload Image',
            uploadInstruction: 'Click to upload or drag an image here',
            uploadFormats: 'Supports JPG, PNG, GIF',
            takePhotoButton: '📷 Take Photo',
            aiImageTitle: 'AI Generated Image',
            aiPromptPlaceholder: 'Describe the hero appearance you want...\nExample: A female knight in silver armor with a glowing sword, standing in a mystical forest.',
            styleLabel: 'Style:',
            styleFantasy: 'Fantasy',
            styleRealistic: 'Realistic',
            styleAnime: 'Anime',
            styleCartoon: 'Cartoon',
            generateHeroImageButton: '🎨 Generate Hero Image',
            generationResultTitle: 'Generation Result',
            confirmImageButton: '✅ Use This Image',
            regenerateButton: '🔄 Regenerate',
            editPromptButton: '✏️ Edit Prompt',
            collaborationStatusTitle: 'Collaboration Status',
            onlinePlayersLabel: 'Online Players:',
            heroLabel1: 'Hero 1',
            heroLabel2: 'Hero 2',
            heroLabel3: 'Hero 3',
            saveHeroButton: '💾 Save Hero',
            previewHeroButton: '👁️ Preview Card',
            closeButton: 'Close',
            villainModalTitle: 'Villain - Story Creation',
            villainImageTitle: 'Villain Image',
            myVillainStoryTitle: 'My Villain Story',
            villainStoryPlaceholder: "Describe the villain's story...",
            uploadFromGalleryButton: 'Upload from Gallery',
            otherVillainStoriesTitle: 'Villain Stories from Other Players',
            player1VillainStoryTitle: 'Player 1 Villain Story',
            villainStoryPlayer1Placeholder: 'Player 1 has not written a villain story yet...',
            player2VillainStoryTitle: 'Player 2 Villain Story',
            villainStoryPlayer2Placeholder: 'Player 2 has not written a villain story yet...',
            player3VillainStoryTitle: 'Player 3 Villain Story',
            villainStoryPlayer3Placeholder: 'Player 3 has not written a villain story yet...',
            completeCreationButton: 'Content Creation Complete',
            allPlayersCompleteLabel: 'All players have finished their stories',
            generateAiSuggestionButton: 'Generate AI Suggestion',
            generateFromSuggestionButton: 'Create Image from Suggestion',
            generateImageButton: 'Generate Image',
            aiSuggestionTitle: 'AI Suggestion',
            villainGeneratedImageTitle: 'Generated Villain Image',
            heroModal1Title: 'Hero 1 - Story Creation',
            heroStoryModalPlaceholder: 'Please enter the hero story...',
            uploadImageButton: 'Upload Image',
            heroModal2Title: 'Hero 2 - Story Creation',
            heroModal3Title: 'Hero 3 - Story Creation',
            weaponModalTitle: 'Hero Weapon - Story Creation',
            myWeaponStoryTitle: 'My Weapon Story',
            weaponStoryPlaceholder: "Describe the weapon's story...",
            weaponImageTitle: 'Weapon Image',
            otherWeaponStoriesTitle: 'Weapon Stories from Other Players',
            player1WeaponStoryTitle: 'Player 1 Weapon Story',
            weaponStoryPlayer1Placeholder: 'Player 1 has not written a weapon story yet...',
            player2WeaponStoryTitle: 'Player 2 Weapon Story',
            weaponStoryPlayer2Placeholder: 'Player 2 has not written a weapon story yet...',
            player3WeaponStoryTitle: 'Player 3 Weapon Story',
            weaponStoryPlayer3Placeholder: 'Player 3 has not written a weapon story yet...',
            weaponGeneratedImageTitle: 'Generated Weapon Image',
            villainGeneratedImageAlt: 'Generated villain image',
            weaponGeneratedImageAlt: 'Generated weapon image',
            heroGeneratedImageAlt: 'Generated hero image',
            heroGeneratedImageAltWithNumber: 'Generated hero {number} image',
            heroImageGenerating: '🎨 Generating...',
            statusGenerating: 'Generating...',
            generateSuggestionAndImageButton: 'Generate Suggestion & Image',
            creationCompletedText: 'Creation Complete',
            errorPrefix: 'Error: ',
            modeEdit: 'Edit Mode',
            modeViewHero: 'View Mode - Player {player} content',
            modeViewVillain: 'View Mode - Villain content',
            modeViewWeapon: 'View Mode - Weapon content',
            modeViewOther: 'View Mode - Other player content',
            errorInputMissing: 'Input element not found',
            errorHeroPromptRequired: 'Please describe the hero appearance',
            errorImageGeneration: 'Image generation failed: {message}',
            errorHeroImageGeneration: 'Failed to generate image for Hero {number}: {message}',
            heroImagePromptTemplate: "Generate a hero card in the selected style using Hero {number}'s story: {story}",
            statusConnecting: 'Connecting...',
            statusConnected: 'Connected',
            statusError: 'Connection failed',
            errorConnectionFailed: 'Connection failed: {message}',
            errorConnectionTimeout: 'Connection timed out',
            errorConnectionRetriesExceeded: 'Connection failed after maximum retries',
            playerNameTemplate: 'Player {id}',
            playerShortLabel: 'P{number}',
            heroLabelTemplate: 'Hero {number}',
            errorInsufficientStoryContent: 'Not enough story content to generate suggestions.',
            errorNetworkIssue: 'Network issue detected. Please refresh and try again.',
            errorTypeImageGeneration: '{type} image generation failed: {message}',
            villainStoryRequiredAlert: 'Please fill in the villain story first.',
            alertNoHeroOrVillainStories: 'No hero or villain stories found.',
            alertGenerationFailedRetry: 'Generation failed, please try again.',
            alertGenerateSuggestionFirst: 'Please generate an AI suggestion first.',
            alertNoHeroOrWeaponStories: 'No hero or weapon stories found.',
            alertNoVillainStories: 'No villain stories found.',
            alertGenerationFailedWithMessage: 'Generation failed: {message}',
            alertCameraPermission: 'Camera access is required. Please use the upload feature.',
            storySuggestionModalTitle: '🎭 AI Story Suggestions',
            storySuggestionLoading: 'AI is analyzing all story content. Generating suggestions...',
            storySuggestionResultTitle: 'Suggestions Based on Current Stories',
            currentContentSummaryTitle: 'Current Content Overview',
            aiStorySuggestionsTitle: 'AI Story Suggestions',
            regenerateSuggestionButton: '🔄 Regenerate Suggestion',
            applySuggestionButton: '📝 Apply to Shared Editor'
        },
        zh: {
            roomSelectionTitle: 'AI卡牌协作故事创作',
            languageLabel: '语言：',
            langEnglish: 'EN',
            langChinese: '中文',
            roomFormTitle: '选择玩家并进入房间',
            selectPlayerLabel: '选择玩家：',
            playerOption1: '玩家 1',
            playerOption2: '玩家 2',
            playerOption3: '玩家 3',
            roomNumberLabel: '房间号：',
            roomNumberPlaceholder: '请输入房间号',
            enterRoomButton: '进入房间',
            mainHeader: '游戏',
            currentPlayerLabel: '玩家：',
            currentRoomLabel: '房间：',
            quitRoomButton: '退出房间',
            heroButton1: '英雄 1',
            heroButton2: '英雄 2',
            heroButton3: '英雄 3',
            villainButton: '反派',
            weaponButton: '武器',
            sharedDraftTitle: '草稿',
            sharedTextPlaceholder: '请在此编写你的故事...',
            storySuggestionButton: 'AI 建议',
            heroCreationTitle: '英雄故事创作工坊',
            heroSelectorTitle: '选择英雄',
            heroTab1: '英雄 1',
            heroTab2: '英雄 2',
            heroTab3: '英雄 3',
            noImagePlaceholder: '暂无图片',
            statusIncomplete: '未完成',
            heroStoryTitle: '英雄故事',
            wordCountLabel: '0 字',
            heroStoryPlaceholder: '在这里编写你的英雄故事...\n\n描述英雄的背景、能力、性格特点和传奇经历。让你的英雄栩栩如生！',
            heroImageTitle: '英雄形象',
            uploadImageTitle: '上传图片',
            uploadInstruction: '点击上传或拖拽图片到此处',
            uploadFormats: '支持 JPG、PNG、GIF 格式',
            takePhotoButton: '📷 拍照',
            aiImageTitle: 'AI 生成图像',
            aiPromptPlaceholder: '描述你想要的英雄形象...\n例如：一位身穿银色盔甲的女骑士，手持发光的长剑，背景是神秘的森林',
            styleLabel: '风格：',
            styleFantasy: '奇幻风格',
            styleRealistic: '写实风格',
            styleAnime: '动漫风格',
            styleCartoon: '卡通风格',
            generateHeroImageButton: '🎨 生成英雄图像',
            generationResultTitle: '生成结果',
            confirmImageButton: '✅ 使用此图像',
            regenerateButton: '🔄 重新生成',
            editPromptButton: '✏️ 修改描述',
            collaborationStatusTitle: '协作状态',
            onlinePlayersLabel: '在线玩家：',
            heroLabel1: '英雄 1',
            heroLabel2: '英雄 2',
            heroLabel3: '英雄 3',
            saveHeroButton: '💾 保存英雄',
            previewHeroButton: '👁️ 预览卡牌',
            closeButton: '关闭',
            villainModalTitle: '反派 - 故事创作',
            villainImageTitle: '反派图片',
            myVillainStoryTitle: '我的反派故事',
            villainStoryPlaceholder: '请描述反派的故事...',
            uploadFromGalleryButton: '从相册上传',
            otherVillainStoriesTitle: '其他玩家的反派故事',
            player1VillainStoryTitle: '玩家1的反派故事',
            villainStoryPlayer1Placeholder: '玩家1还未编写反派故事...',
            player2VillainStoryTitle: '玩家2的反派故事',
            villainStoryPlayer2Placeholder: '玩家2还未编写反派故事...',
            player3VillainStoryTitle: '玩家3的反派故事',
            villainStoryPlayer3Placeholder: '玩家3还未编写反派故事...',
            completeCreationButton: '已完成内容创作',
            allPlayersCompleteLabel: '所有玩家已完成创作',
            generateAiSuggestionButton: '生成AI建议',
            generateFromSuggestionButton: '根据AI建议生成图片',
            generateImageButton: '生成图片',
            aiSuggestionTitle: 'AI建议',
            villainGeneratedImageTitle: '生成的反派图像',
            heroModal1Title: '英雄1 - 故事创作',
            heroStoryModalPlaceholder: '请输入英雄故事...',
            uploadImageButton: '上传图片',
            heroModal2Title: '英雄2 - 故事创作',
            heroModal3Title: '英雄3 - 故事创作',
            weaponModalTitle: '英雄武器 - 故事创作',
            myWeaponStoryTitle: '我的武器故事',
            weaponStoryPlaceholder: '请描述武器的故事...',
            weaponImageTitle: '武器图片',
            otherWeaponStoriesTitle: '其他玩家的武器故事',
            player1WeaponStoryTitle: '玩家1的武器故事',
            weaponStoryPlayer1Placeholder: '玩家1还未编写武器故事...',
            player2WeaponStoryTitle: '玩家2的武器故事',
            weaponStoryPlayer2Placeholder: '玩家2还未编写武器故事...',
            player3WeaponStoryTitle: '玩家3的武器故事',
            weaponStoryPlayer3Placeholder: '玩家3还未编写武器故事...',
            weaponGeneratedImageTitle: '生成的武器图像',
            villainGeneratedImageAlt: '生成的反派图像',
            weaponGeneratedImageAlt: '生成的武器图像',
            heroGeneratedImageAlt: '生成的英雄图像',
            heroGeneratedImageAltWithNumber: '生成的英雄{number}图像',
            heroImageGenerating: '🎨 生成中...',
            statusGenerating: '生成中...',
            generateSuggestionAndImageButton: '生成建议及图片',
            creationCompletedText: '已完成创作',
            errorPrefix: '错误：',
            modeEdit: '编辑模式',
            modeViewHero: '查看模式 - 玩家{player}的内容',
            modeViewVillain: '查看模式 - 反派内容',
            modeViewWeapon: '查看模式 - 武器内容',
            modeViewOther: '查看模式 - 其他玩家的内容',
            errorInputMissing: '找不到输入元素',
            errorHeroPromptRequired: '请输入英雄形象描述',
            errorImageGeneration: '图像生成失败：{message}',
            errorHeroImageGeneration: '英雄{number}图像生成失败：{message}',
            heroImagePromptTemplate: '请根据图片卡牌的风格，结合【英雄{number}号的英雄故事：{story}】生成新的英雄卡牌',
            statusConnecting: '连接中...',
            statusConnected: '已连接',
            statusError: '连接失败',
            errorConnectionFailed: '连接失败：{message}',
            errorConnectionTimeout: '连接超时',
            errorConnectionRetriesExceeded: '连接失败，已达到最大重试次数',
            playerNameTemplate: '玩家{id}',
            playerShortLabel: '玩家{number}',
            heroLabelTemplate: '英雄 {number}',
            errorInsufficientStoryContent: '没有找到足够的故事内容来生成建议',
            errorNetworkIssue: '网络连接异常，请刷新页面重试',
            errorTypeImageGeneration: '{type}图像生成失败：{message}',
            villainStoryRequiredAlert: '请先填写反派故事内容',
            alertNoHeroOrVillainStories: '没有找到任何英雄或反派故事',
            alertGenerationFailedRetry: '生成失败，请重试',
            alertGenerateSuggestionFirst: '请先生成AI建议',
            alertNoHeroOrWeaponStories: '没有找到任何英雄或武器故事',
            alertNoVillainStories: '没有找到任何反派故事',
            alertGenerationFailedWithMessage: '生成失败：{message}',
            alertCameraPermission: '拍照功能需要摄像头权限，请使用上传图片功能',
            storySuggestionModalTitle: '🎭 AI故事建议',
            storySuggestionLoading: 'AI正在分析所有故事内容，生成建议中...',
            storySuggestionResultTitle: '基于当前故事的建议',
            currentContentSummaryTitle: '当前内容概览',
            aiStorySuggestionsTitle: 'AI故事建议',
            regenerateSuggestionButton: '🔄 重新生成建议',
            applySuggestionButton: '📝 应用到共同编辑区'
        }
    };

    let currentLanguage = 'en';

    function getTranslation(lang, key, fallback) {
        return translations[lang]?.[key] ?? fallback ?? translations.en[key] ?? key;
    }

    function applyTranslations() {
        const elements = document.querySelectorAll('[data-i18n]');
        elements.forEach((element) => {
            const key = element.getAttribute('data-i18n');
            element.textContent = getTranslation(currentLanguage, key, element.textContent);
        });

        document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
            const key = element.getAttribute('data-i18n-placeholder');
            const translation = getTranslation(currentLanguage, key, element.getAttribute('placeholder'));
            element.setAttribute('placeholder', translation);
        });

        document.querySelectorAll('[data-i18n-value]').forEach((element) => {
            const key = element.getAttribute('data-i18n-value');
            const translation = getTranslation(currentLanguage, key, element.value);
            element.value = translation;
        });

        document.documentElement.setAttribute('lang', currentLanguage === 'zh' ? 'zh-Hans' : 'en');

        document.querySelectorAll('.lang-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.getAttribute('data-lang') === currentLanguage);
        });
    }

    function setLanguage(lang) {
        if (!translations[lang]) {
            console.warn(`Unsupported language: ${lang}`);
            return;
        }
        currentLanguage = lang;
        try {
            localStorage.setItem('preferredLanguage', lang);
        } catch (error) {
            console.warn('Failed to store language preference:', error);
        }
        applyTranslations();
    }

    function setupLanguageButtons() {
        document.querySelectorAll('.lang-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const lang = btn.getAttribute('data-lang');
                setLanguage(lang);
            });
        });
    }

    function initLanguage() {
        try {
            const stored = localStorage.getItem('preferredLanguage');
            if (stored && translations[stored]) {
                currentLanguage = stored;
            }
        } catch (error) {
            console.warn('Failed to read language preference:', error);
        }
        applyTranslations();
    }

    window.i18n = {
        setLanguage,
        applyTranslations,
        t(key, fallback) {
            return getTranslation(currentLanguage, key, fallback);
        },
        getCurrentLanguage() {
            return currentLanguage;
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        setupLanguageButtons();
        initLanguage();
    });
})();
