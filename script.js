const ZOOM_INICIAL = 0.7;
const TIEMPO_OCULTAR_CONTROLES = 1000;
const TIEMPO_GUARDADO_AUTOMATICO = 3000;
const AI_DAILY_LIMIT = 30;

let projects = [];
let currentProjectId = null;
let slides = [];
let currentSlideIndex = 0;
let isPresentationMode = false;
let sidebarOpen = true;
let isGenerating = false;
let isSaved = true;
let saveMode = 'auto';
let autoSaveInterval = null;
let isInLobby = true;
let currentImageTarget = null;
let transitionType = 'none';
let controlsHideTimer = null;
let presentationZoom = ZOOM_INICIAL;

const GEMINI_API_KEY = 'AIzaSyCqzytyN8cOpl4bfmh5hrxyLj7mUdgjk5E';
const GEMINI_MODEL = 'gemini-2.0-flash-lite';

function getAILimitData() {
    const data = localStorage.getItem('aiLimitData');
    if (!data) {
        return { count: 0, resetTime: Date.now() + 24 * 60 * 60 * 1000 };
    }
    return JSON.parse(data);
}

function saveAILimitData(data) {
    localStorage.setItem('aiLimitData', JSON.stringify(data));
}

function checkAndResetAILimit() {
    const data = getAILimitData();
    if (Date.now() >= data.resetTime) {
        data.count = 0;
        data.resetTime = Date.now() + 24 * 60 * 60 * 1000;
        saveAILimitData(data);
    }
    return data;
}

function incrementAIUsage() {
    const data = checkAndResetAILimit();
    data.count++;
    saveAILimitData(data);
    updateAILimitDisplay();
    return data.count;
}

function resetAILimit() {
    const data = { count: 0, resetTime: Date.now() + 24 * 60 * 60 * 1000 };
    saveAILimitData(data);
    updateAILimitDisplay();
}

function updateAILimitDisplay() {
    const limitText = document.getElementById('aiLimitText');
    const limitIndicator = document.getElementById('aiLimitIndicator');
    
    if (!limitText || !limitIndicator) return;
    
    const data = checkAndResetAILimit();
    const remaining = AI_DAILY_LIMIT - data.count;
    
    limitText.textContent = `${remaining}/${AI_DAILY_LIMIT}`;
    
    limitIndicator.classList.remove('warning', 'danger');
    
    if (remaining <= 0) {
        limitIndicator.classList.add('danger');
    } else if (remaining <= 5) {
        limitIndicator.classList.add('warning');
    }
}

function getTimeUntilReset() {
    const data = getAILimitData();
    const timeLeft = data.resetTime - Date.now();
    const hours = Math.floor(timeLeft / (1000 * 60 * 60));
    const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
    
    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
}

function canUseAI() {
    const data = checkAndResetAILimit();
    return data.count < AI_DAILY_LIMIT;
}

function showToast(message, type = 'info') {
    const toastContainer = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ';
    
    toast.innerHTML = `
        <div class="toast-icon">${icon}</div>
        <div class="toast-message">${message}</div>
    `;
    
    toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 5000);
}

const sidebar = document.getElementById('sidebar');
const slideList = document.getElementById('slideList');
const currentSlideEl = document.getElementById('currentSlide');
const presentationMode = document.getElementById('presentationMode');
const presentationSlide = document.getElementById('presentationSlide');
const slideCounter = document.getElementById('slideCounter');
const progressFill = document.getElementById('progressFill');
const aiPrompt = document.getElementById('aiPrompt');
const generateBtn = document.getElementById('generateBtn');
const saveBtn = document.getElementById('saveBtn');
const settingsBtn = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const closeModal = document.getElementById('closeModal');

function setupEventListeners() {
    document.getElementById('toggleSidebar').addEventListener('click', toggleSidebar);
    document.getElementById('presentBtn').addEventListener('click', startPresentation);

    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => switchTab(e.currentTarget.dataset.tab));
    });

    generateBtn.addEventListener('click', executeAICommand);

    document.querySelectorAll('.bg-option').forEach(option => {
        option.addEventListener('click', (e) => changeBackground(e.target.dataset.bg));
    });

    document.querySelectorAll('.layout-btn').forEach(btn => {
        btn.addEventListener('click', (e) => changeLayout(e.currentTarget.dataset.layout));
    });

    document.getElementById('addSlideBtn').addEventListener('click', addSlide);
    document.getElementById('addSlideToolbarBtn').addEventListener('click', addSlide);
    document.getElementById('deleteSlideBtn').addEventListener('click', deleteSlide);
    document.getElementById('addImageBtn').addEventListener('click', () => {
        const slide = slides[currentSlideIndex];
        if (slide.layout === 'image-background') {
            openImagePicker('background');
        } else if (slide.layout === 'two-column') {
            openImagePicker('column');
        } else {
            openImagePicker('main');
        }
    });
    document.getElementById('downloadVideoBtn').addEventListener('click', downloadVideo);

    document.getElementById('prevSlide').addEventListener('click', previousSlide);
    document.getElementById('nextSlide').addEventListener('click', nextSlide);
    document.getElementById('fullscreenBtn').addEventListener('click', toggleFullscreen);
    document.getElementById('zoomInBtn').addEventListener('click', zoomIn);
    document.getElementById('zoomOutBtn').addEventListener('click', zoomOut);
    document.getElementById('exitPresentation').addEventListener('click', exitPresentation);

    document.addEventListener('keydown', handleKeyboard);

    saveBtn.addEventListener('click', savePresentation);
    settingsBtn.addEventListener('click', openSettingsModal);
    closeModal.addEventListener('click', closeSettingsModal);
    
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) {
            closeSettingsModal();
        }
    });

    document.getElementById('transitionsBtn').addEventListener('click', openTransitionsModal);
    document.getElementById('closeTransitionsModal').addEventListener('click', closeTransitionsModal);
    
    const transitionsModal = document.getElementById('transitionsModal');
    transitionsModal.addEventListener('click', (e) => {
        if (e.target === transitionsModal) {
            closeTransitionsModal();
        }
    });

    document.querySelectorAll('input[name="saveMode"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            saveMode = e.target.value;
            localStorage.setItem('saveMode', saveMode);
            
            if (saveMode === 'auto') {
                startAutoSave();
            } else {
                stopAutoSave();
            }
        });
    });

    document.querySelectorAll('input[name="transitionType"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            transitionType = e.target.value;
            localStorage.setItem('transitionType', transitionType);
            showToast(`Transición cambiada a: ${e.target.parentElement.querySelector('strong').textContent}`, 'success');
        });
    });

    const imageUpload = document.getElementById('imageUpload');
    imageUpload.addEventListener('change', handleImageUpload);
}

function toggleSidebar() {
    sidebarOpen = !sidebarOpen;
    sidebar.classList.toggle('hidden', !sidebarOpen);
}

function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    document.querySelectorAll('.tab-panel').forEach(panel => {
        panel.classList.toggle('active', panel.id === `${tabName}-tab`);
    });
}

async function executeAICommand() {
    const command = aiPrompt.value.trim();
    if (!command || isGenerating) return;

    if (command === 'DevCenter=plus') {
        resetAILimit();
        aiPrompt.value = '';
        showToast('Límite actualizado', 'success');
        return;
    }

    if (!canUseAI()) {
        const timeLeft = getTimeUntilReset();
        showToast(`Has alcanzado el límite de mensajes de IA por hoy. Se reiniciará en ${timeLeft}`, 'error');
        return;
    }

    setGenerating(true);

    try {
        const slidesInfo = slides.map((s, i) => 
            `Diapositiva ${i + 1}: Título="${s.title}", Contenido="${s.content}", Color="${s.background}", Diseño="${s.layout}"`
        ).join('\n');
        
        const prompt = `Eres un asistente IA SÚPER INTELIGENTE y CREATIVO especializado en crear presentaciones de PowerPoint profesionales. Puedes entender comandos simples y crear presentaciones COMPLETAS automáticamente.

CONTEXTO ACTUAL:
- Diapositiva actual: ${currentSlideIndex + 1}
- Total de diapositivas: ${slides.length}
${slides.length > 0 ? `\nDIAPOSITIVAS EXISTENTES:\n${slidesInfo}` : '\nNo hay diapositivas aún.'}

COMANDO DEL USUARIO: "${command}"

🚀 SUPERPODERES QUE TIENES:

1. **CREAR PRESENTACIONES COMPLETAS**: Si el usuario dice "crea una presentación sobre X" o similar, crea MÚLTIPLES diapositivas profesionales (5-10 diapositivas) sobre el tema incluyendo:
   - Diapositiva de título/portada
   - Introducción
   - 3-6 diapositivas de contenido principal
   - Conclusión
   - Diapositiva de cierre/gracias

2. **ACCIONES MÚLTIPLES**: Puedes ejecutar VARIAS acciones a la vez (crear múltiples diapositivas, eliminar varias, modificar varias)

3. **EDICIÓN INTELIGENTE**: Modificar contenido, colores y diseños de una o varias diapositivas

4. **CREATIVIDAD**: Generar contenido profesional, atractivo y bien estructurado automáticamente

5. **TRANSICIONES**: Puedes cambiar el tipo de transición entre diapositivas

COLORES DISPONIBLES: "white", "gradient-blue", "gradient-purple", "gradient-green", "gradient-orange", "gradient-red", "gradient-pink", "dark", "black"
DISEÑOS DISPONIBLES: "title-content", "title-only", "content-only", "two-column", "image-left", "image-right", "image-background"
TRANSICIONES DISPONIBLES: "none", "fade", "slide", "zoom"

📝 IMPORTANTE - FORMATO DEL CONTENIDO:
- El contenido de las diapositivas SOPORTA MARKDOWN
- Usa listas con asteriscos (*) o guiones (-)
- Usa negritas con **texto en negrita**
- Usa cursivas con *texto en cursiva*
- Puedes usar subtítulos con ## o ###
- Ejemplo de lista:
  * **Punto importante:** Descripción del punto
  * **Otro punto:** Otra descripción

📋 FORMATO DE RESPUESTA (SOLO JSON VÁLIDO):

Para CREAR PRESENTACIÓN COMPLETA o MÚLTIPLES ACCIONES, usa un ARRAY:
{
  "actions": [
    {
      "action": "delete_all",
      "message": "Eliminando presentación anterior..."
    },
    {
      "action": "create",
      "slide": {
        "title": "Título Principal",
        "content": "Subtítulo o descripción",
        "layout": "title-only",
        "background": "gradient-blue"
      }
    },
    {
      "action": "create",
      "slide": {
        "title": "Introducción",
        "content": "Contenido de introducción...",
        "layout": "title-content",
        "background": "white"
      }
    }
  ],
  "message": "He creado una presentación completa de [X] diapositivas sobre [tema]"
}

Para UNA SOLA ACCIÓN:
{
  "action": "create",
  "slide": {
    "title": "Título",
    "content": "Contenido detallado y profesional",
    "layout": "title-content",
    "background": "gradient-blue"
  },
  "message": "He creado una diapositiva sobre [tema]"
}

Para ELIMINAR TODAS y EMPEZAR DE CERO:
{
  "action": "delete_all",
  "message": "He eliminado todas las diapositivas"
}

Para MODIFICAR VARIAS diapositivas:
{
  "actions": [
    {
      "action": "modify",
      "slideIndex": 0,
      "changes": {"background": "gradient-purple"}
    },
    {
      "action": "modify", 
      "slideIndex": 1,
      "changes": {"background": "gradient-purple"}
    }
  ],
  "message": "He modificado varias diapositivas"
}

Para CAMBIAR TRANSICIONES:
{
  "action": "set_transition",
  "transition": "fade",
  "message": "He cambiado la transición a fade"
}

🎯 REGLAS IMPORTANTES:
- Si el usuario pide "crea una presentación", "haz una presentación", "necesito presentación sobre X": crea una presentación COMPLETA (5-10 diapositivas)
- Sé CREATIVO: genera contenido profesional y atractivo
- Varía los colores: usa diferentes fondos para hacer la presentación visualmente atractiva
- Estructura lógica: portada → introducción → contenido → conclusión
- Contenido detallado: no uses textos genéricos, sé específico y útil
- SIEMPRE responde en JSON válido
- Usa español para TODO el contenido`;

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: prompt
                    }]
                }]
            })
        });

        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error?.message || 'Error en la respuesta de la API');
        }

        const aiResponse = data.candidates[0].content.parts[0].text;
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        
        if (!jsonMatch) {
            throw new Error('No se pudo extraer JSON de la respuesta');
        }

        const result = JSON.parse(jsonMatch[0]);
        
        incrementAIUsage();
        
        if (result.actions && Array.isArray(result.actions)) {
            for (const action of result.actions) {
                handleAIResponse(action);
            }
        } else {
            handleAIResponse(result);
        }
        
        renderSlideNavigation();
        renderCurrentSlide();
        updateSlideCounter();
        
        aiPrompt.value = '';
        showToast(result.message || 'Comando ejecutado correctamente', 'success');
    } catch (error) {
        console.error('Error:', error);
        showToast('Error al procesar el comando: ' + error.message, 'error');
    } finally {
        setGenerating(false);
    }
}

function handleAIResponse(result) {
    switch (result.action) {
        case 'create':
            if (result.slide) {
                const newSlide = {
                    id: Date.now().toString() + Math.random(),
                    title: result.slide.title || 'Nueva Diapositiva',
                    content: result.slide.content || 'Contenido',
                    layout: result.slide.layout || 'title-content',
                    background: result.slide.background || 'white'
                };
                slides.push(newSlide);
                currentSlideIndex = slides.length - 1;
                markAsUnsaved();
            }
            break;

        case 'delete':
            if (result.slideIndex !== undefined && result.slideIndex >= 0 && result.slideIndex < slides.length) {
                slides.splice(result.slideIndex, 1);
                if (currentSlideIndex >= slides.length) {
                    currentSlideIndex = Math.max(0, slides.length - 1);
                }
                markAsUnsaved();
            }
            break;

        case 'delete_all':
            slides = [];
            currentSlideIndex = 0;
            markAsUnsaved();
            break;

        case 'modify':
            if (result.slideIndex !== undefined && result.slideIndex >= 0 && result.slideIndex < slides.length) {
                const slide = slides[result.slideIndex];
                if (result.changes) {
                    if (result.changes.title !== undefined) slide.title = result.changes.title;
                    if (result.changes.content !== undefined) slide.content = result.changes.content;
                    if (result.changes.background !== undefined) slide.background = result.changes.background;
                    if (result.changes.layout !== undefined) slide.layout = result.changes.layout;
                }
                markAsUnsaved();
            }
            break;

        case 'list':
            break;

        case 'set_transition':
            if (result.transition && ['none', 'fade', 'slide', 'zoom'].includes(result.transition)) {
                transitionType = result.transition;
                localStorage.setItem('transitionType', transitionType);
                const idMap = {
                    'none': 'transitionNone',
                    'fade': 'transitionFade',
                    'slide': 'transitionSlide',
                    'zoom': 'transitionZoom'
                };
                const radioBtn = document.getElementById(idMap[result.transition]);
                if (radioBtn) {
                    radioBtn.checked = true;
                }
            }
            break;

        default:
            console.log('Acción no reconocida:', result.action);
    }
}

function setGenerating(generating) {
    isGenerating = generating;
    generateBtn.disabled = generating;
    generateBtn.innerHTML = generating ? 
        `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="60" style="animation: spin 1s linear infinite;"></circle>
        </svg> Procesando...` : 
        `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"></path>
        </svg> Ejecutar Comando IA`;
}

function changeBackground(background) {
    document.querySelectorAll('.bg-option').forEach(option => {
        option.classList.toggle('active', option.dataset.bg === background);
    });

    updateSlide(currentSlideIndex, {
        ...slides[currentSlideIndex],
        background: background
    });

    renderCurrentSlide();
    renderSlideNavigation();
    markAsUnsaved();
}

function changeLayout(layout) {
    document.querySelectorAll('.layout-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.layout === layout);
    });

    updateSlide(currentSlideIndex, {
        ...slides[currentSlideIndex],
        layout: layout
    });

    renderCurrentSlide();
    updateImageButtonVisibility();
    markAsUnsaved();
}

function addSlide() {
    const newSlide = {
        id: Date.now().toString(),
        title: 'Nueva Diapositiva',
        content: 'Haz clic para editar el contenido',
        layout: 'title-content',
        background: 'white'
    };

    slides.push(newSlide);
    currentSlideIndex = slides.length - 1;

    renderSlideNavigation();
    renderCurrentSlide();
    updateSlideCounter();
    updateImageButtonVisibility();
    markAsUnsaved();
}

function deleteSlide() {
    if (slides.length <= 1) {
        showToast('No puedes eliminar la única diapositiva', 'error');
        return;
    }

    slides.splice(currentSlideIndex, 1);
    
    if (currentSlideIndex >= slides.length) {
        currentSlideIndex = slides.length - 1;
    }

    renderSlideNavigation();
    renderCurrentSlide();
    updateSlideCounter();
    updateImageButtonVisibility();
    markAsUnsaved();
    showToast('Diapositiva eliminada', 'success');
}

async function downloadVideo() {
    if (slides.length === 0) {
        showToast('No hay diapositivas para exportar', 'error');
        return;
    }

    const videoProgressModal = document.getElementById('videoProgressModal');
    const progressStatus = document.getElementById('progressStatus');
    const progressPercent = document.getElementById('progressPercent');
    const videoProgressBar = document.getElementById('videoProgressBar');
    const downloadVideoSection = document.getElementById('downloadVideoSection');
    
    videoProgressModal.classList.remove('hidden');
    downloadVideoSection.classList.add('hidden');
    progressStatus.textContent = 'Iniciando generación...';
    progressPercent.textContent = '0%';
    videoProgressBar.style.width = '0%';

    let videoBlob = null;

    try {
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 1080;
        
        const ctx = canvas.getContext('2d');

        const stream = canvas.captureStream(30);
        const mediaRecorder = new MediaRecorder(stream, {
            mimeType: 'video/webm;codecs=vp9',
            videoBitsPerSecond: 5000000
        });

        const chunks = [];
        mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) {
                chunks.push(e.data);
            }
        };

        const recordingFinished = new Promise((resolve) => {
            mediaRecorder.onstop = () => resolve(chunks);
        });

        mediaRecorder.start();

        const duration = 3000;
        const transitionDuration = transitionType === 'none' ? 0 : 500;
        const fps = 60;
        const frameTime = 1000 / fps;

        progressStatus.textContent = 'Renderizando diapositivas...';

        for (let slideIndex = 0; slideIndex < slides.length; slideIndex++) {
            const slide = slides[slideIndex];
            
            const tempContainer = document.createElement('div');
            tempContainer.style.position = 'fixed';
            tempContainer.style.top = '-10000px';
            tempContainer.style.left = '-10000px';
            tempContainer.style.width = '1920px';
            tempContainer.style.height = '1080px';
            document.body.appendChild(tempContainer);

            const slideElement = document.createElement('div');
            slideElement.className = `slide-preview slide-bg-${slide.background}`;
            slideElement.style.width = '1920px';
            slideElement.style.height = '1080px';
            slideElement.style.position = 'relative';
            slideElement.style.display = 'flex';
            slideElement.style.flexDirection = 'column';
            slideElement.style.padding = '60px';
            slideElement.style.boxSizing = 'border-box';
            
            const backgrounds = {
                'white': '#ffffff',
                'gradient-blue': 'linear-gradient(135deg, #60a5fa, #3b82f6)',
                'gradient-purple': 'linear-gradient(135deg, #a78bfa, #8b5cf6)',
                'gradient-green': 'linear-gradient(135deg, #34d399, #10b981)',
                'gradient-orange': 'linear-gradient(135deg, #fb923c, #f97316)',
                'gradient-red': 'linear-gradient(135deg, #f87171, #ef4444)',
                'gradient-pink': 'linear-gradient(135deg, #f9a8d4, #ec4899)',
                'dark': '#1e293b',
                'black': '#000000'
            };
            
            if (backgrounds[slide.background]) {
                slideElement.style.background = backgrounds[slide.background];
            }
            
            if (slide.background !== 'white') {
                slideElement.style.color = 'white';
            }
            
            const layoutClass = `slide-layout-${slide.layout}`;
            let content = '';

            if (slide.layout === 'title-only') {
                content = `<div class="${layoutClass}" style="display: flex; align-items: center; justify-content: center; flex: 1;"><h1 style="font-size: 96px; font-weight: bold; text-align: center;">${slide.title}</h1></div>`;
            } else if (slide.layout === 'content-only') {
                content = `<div class="${layoutClass}" style="display: flex; align-items: center; justify-content: center; flex: 1;"><div style="font-size: 48px; line-height: 1.6; text-align: center; max-width: 80%;">${renderMarkdown(slide.content)}</div></div>`;
            } else if (slide.layout === 'two-column') {
                content = `<div class="${layoutClass}" style="display: flex; flex-direction: column; flex: 1;">
                    <h1 style="font-size: 72px; font-weight: bold; text-align: center; margin-bottom: 48px;">${slide.title}</h1>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 48px; flex: 1; align-items: center;">
                        <div style="font-size: 32px; line-height: 1.6;">${renderMarkdown(slide.content)}</div>
                        <div style="display: flex; align-items: center; justify-content: center; height: 500px; border-radius: 12px; overflow: hidden;">
                            ${slide.columnImage ? `<img src="${slide.columnImage}" style="width: 100%; height: 100%; object-fit: cover;">` : '<div style="font-size: 96px;">📊</div>'}
                        </div>
                    </div>
                </div>`;
            } else if (slide.layout === 'image-left') {
                content = `<div class="${layoutClass}" style="display: flex; flex-direction: column; flex: 1;">
                    <h1 style="font-size: 72px; font-weight: bold; text-align: center; margin-bottom: 48px;">${slide.title}</h1>
                    <div style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 48px; flex: 1; align-items: center;">
                        <div style="width: 100%; height: 500px; display: flex; align-items: center; justify-content: center; border-radius: 12px; overflow: hidden;">
                            ${slide.mainImage ? `<img src="${slide.mainImage}" style="width: 100%; height: 100%; object-fit: cover;">` : '<div style="font-size: 96px;">🖼️</div>'}
                        </div>
                        <div style="font-size: 32px; line-height: 1.6;">${renderMarkdown(slide.content)}</div>
                    </div>
                </div>`;
            } else if (slide.layout === 'image-right') {
                content = `<div class="${layoutClass}" style="display: flex; flex-direction: column; flex: 1;">
                    <h1 style="font-size: 72px; font-weight: bold; text-align: center; margin-bottom: 48px;">${slide.title}</h1>
                    <div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 48px; flex: 1; align-items: center;">
                        <div style="font-size: 32px; line-height: 1.6;">${renderMarkdown(slide.content)}</div>
                        <div style="width: 100%; height: 500px; display: flex; align-items: center; justify-content: center; border-radius: 12px; overflow: hidden;">
                            ${slide.mainImage ? `<img src="${slide.mainImage}" style="width: 100%; height: 100%; object-fit: cover;">` : '<div style="font-size: 96px;">🖼️</div>'}
                        </div>
                    </div>
                </div>`;
            } else if (slide.layout === 'image-background') {
                content = `<div class="${layoutClass}" style="position: relative; display: flex; align-items: center; justify-content: center; flex: 1;">
                    ${slide.backgroundImage ? `<div style="position: absolute; top: -60px; left: -60px; right: -60px; bottom: -60px; z-index: 0;"><img src="${slide.backgroundImage}" style="width: 100%; height: 100%; object-fit: cover;"></div>` : ''}
                    <div style="position: relative; z-index: 2; text-align: center; max-width: 80%;">
                        <h1 style="font-size: 96px; font-weight: bold; text-shadow: 2px 2px 8px rgba(0,0,0,0.7); margin-bottom: 32px;">${slide.title}</h1>
                        <div style="font-size: 36px; line-height: 1.6; text-shadow: 1px 1px 4px rgba(0,0,0,0.7);">${renderMarkdown(slide.content)}</div>
                    </div>
                </div>`;
            } else {
                content = `<div class="${layoutClass}" style="display: flex; flex-direction: column; flex: 1;">
                    <h1 style="font-size: 72px; font-weight: bold; text-align: center; margin-bottom: 48px;">${slide.title}</h1>
                    <div style="font-size: 32px; line-height: 1.6; text-align: center; max-width: 80%; margin: 0 auto;">${renderMarkdown(slide.content)}</div>
                </div>`;
            }

            slideElement.innerHTML = content;
            tempContainer.appendChild(slideElement);

            const slideCanvas = await html2canvas(slideElement, {
                width: 1920,
                height: 1080,
                scale: 1,
                useCORS: true,
                allowTaint: true,
                logging: false,
                backgroundColor: null
            });

            document.body.removeChild(tempContainer);

            const totalFrames = Math.floor(duration / frameTime);
            for (let frame = 0; frame < totalFrames; frame++) {
                let opacity = 1;

                if (transitionType !== 'none' && slideIndex > 0 && frame < transitionDuration / frameTime) {
                    opacity = frame / (transitionDuration / frameTime);
                }

                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.globalAlpha = opacity;
                ctx.drawImage(slideCanvas, 0, 0, canvas.width, canvas.height);
                ctx.globalAlpha = 1;

                await new Promise(resolve => setTimeout(resolve, frameTime));
            }

            const progress = Math.round(((slideIndex + 1) / slides.length) * 100);
            progressPercent.textContent = `${progress}%`;
            videoProgressBar.style.width = `${progress}%`;
            progressStatus.textContent = `Procesando diapositiva ${slideIndex + 1} de ${slides.length}`;
        }

        progressStatus.textContent = 'Finalizando video...';
        mediaRecorder.stop();
        const recordedChunks = await recordingFinished;

        videoBlob = new Blob(recordedChunks, { type: 'video/webm' });
        
        progressStatus.textContent = '¡Completado!';
        progressPercent.textContent = '100%';
        videoProgressBar.style.width = '100%';
        
        downloadVideoSection.classList.remove('hidden');
        
        document.getElementById('downloadVideoNow').onclick = () => {
            const url = URL.createObjectURL(videoBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'presentacion.webm';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('¡Video descargado exitosamente!', 'success');
        };

        document.getElementById('closeVideoModal').onclick = () => {
            videoProgressModal.classList.add('hidden');
        };

    } catch (error) {
        console.error('Error al generar el video:', error);
        showToast('Error al generar el video: ' + error.message, 'error');
        videoProgressModal.classList.add('hidden');
    }
}

function updateImageButtonVisibility() {
    const addImageBtn = document.getElementById('addImageBtn');
    if (slides.length === 0) {
        addImageBtn.style.display = 'none';
        return;
    }
    
    const currentLayout = slides[currentSlideIndex].layout;
    const imageLayouts = ['image-background', 'image-left', 'image-right', 'two-column'];
    
    if (imageLayouts.includes(currentLayout)) {
        addImageBtn.style.display = 'inline-flex';
    } else {
        addImageBtn.style.display = 'none';
    }
}

function selectSlide(index) {
    currentSlideIndex = index;
    renderCurrentSlide();
    updateSlideCounter();
    updateImageButtonVisibility();

    document.querySelectorAll('.slide-thumbnail').forEach((thumb, i) => {
        thumb.classList.toggle('active', i === index);
    });
    
    if (saveMode === 'auto' && !isSaved) {
        savePresentation();
    }
}

function updateSlide(index, updatedSlide) {
    slides[index] = updatedSlide;
    renderSlideNavigation();
    markAsUnsaved();
}

function renderMarkdown(text) {
    if (typeof marked !== 'undefined' && typeof DOMPurify !== 'undefined') {
        const html = marked.parse(text);
        return DOMPurify.sanitize(html);
    }
    return text;
}

function renderSlideNavigation() {
    slideList.innerHTML = '';

    slides.forEach((slide, index) => {
        const thumbnail = document.createElement('div');
        thumbnail.className = `slide-thumbnail slide-bg-${slide.background} ${index === currentSlideIndex ? 'active' : ''}`;
        thumbnail.addEventListener('click', () => selectSlide(index));

        thumbnail.innerHTML = `
            <div class="slide-number">${index + 1}</div>
            <div class="slide-content">
                <div class="slide-title">${slide.title}</div>
                <div class="slide-text">${slide.content}</div>
            </div>
        `;

        slideList.appendChild(thumbnail);
    });
}

function openImagePicker(target) {
    currentImageTarget = target;
    document.getElementById('imageUpload').click();
}

function handleImageUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        const imageData = e.target.result;
        const slide = slides[currentSlideIndex];
        
        if (currentImageTarget === 'background' || slide.layout === 'image-background') {
            slide.backgroundImage = imageData;
        } else if (slide.layout === 'two-column') {
            slide.columnImage = imageData;
        } else {
            slide.mainImage = imageData;
        }
        
        updateSlide(currentSlideIndex, slide);
        renderCurrentSlide();
        showToast('Imagen agregada correctamente', 'success');
    };
    
    reader.readAsDataURL(file);
    event.target.value = '';
}

function renderCurrentSlide() {
    if (slides.length === 0) {
        currentSlideEl.innerHTML = '<div style="display: flex; align-items: center; justify-content: center; height: 100%; color: #666; font-size: 18px;">No hay diapositivas. Usa la IA para crear una presentación.</div>';
        return;
    }
    
    const slide = slides[currentSlideIndex];
    currentSlideEl.className = `slide-preview slide-bg-${slide.background}`;

    const layoutClass = `slide-layout-${slide.layout}`;

    let content = '';

    switch (slide.layout) {
        case 'title-only':
            content = `
                <div class="${layoutClass}">
                    <input type="text" class="slide-title-input" value="${slide.title}" 
                           onchange="updateSlideTitle(this.value)" style="font-size: 72px;">
                </div>
            `;
            break;
        case 'content-only':
            content = `
                <div class="${layoutClass}">
                    <textarea class="slide-content-input" onchange="updateSlideContent(this.value)" 
                              style="font-size: 32px;">${slide.content}</textarea>
                </div>
            `;
            break;
        case 'two-column':
            content = `
                <div class="${layoutClass}">
                    <input type="text" class="slide-title-input" value="${slide.title}" 
                           onchange="updateSlideTitle(this.value)">
                    <div class="two-column-container">
                        <textarea class="slide-content-input" onchange="updateSlideContent(this.value)">${slide.content}</textarea>
                        <div class="column-placeholder" onclick="openImagePicker('column')">
                            ${slide.columnImage ? `<img src="${slide.columnImage}" alt="Imagen">` : `
                                <div>
                                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                        <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                        <polyline points="21,15 16,10 5,21"></polyline>
                                    </svg>
                                    <p>Añadir Imagen</p>
                                </div>
                            `}
                        </div>
                    </div>
                </div>
            `;
            break;
        case 'image-left':
            content = `
                <div class="${layoutClass}">
                    <input type="text" class="slide-title-input" value="${slide.title}" 
                           onchange="updateSlideTitle(this.value)">
                    <div class="image-container">
                        <div class="image-placeholder" onclick="openImagePicker('main')">
                            ${slide.mainImage ? `<img src="${slide.mainImage}" alt="Imagen">` : `
                                <div>
                                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                        <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                        <polyline points="21,15 16,10 5,21"></polyline>
                                    </svg>
                                    <p>Haz clic para seleccionar una imagen</p>
                                </div>
                            `}
                        </div>
                        <textarea class="slide-content-input" onchange="updateSlideContent(this.value)">${slide.content}</textarea>
                    </div>
                </div>
            `;
            break;
        case 'image-right':
            content = `
                <div class="${layoutClass}">
                    <input type="text" class="slide-title-input" value="${slide.title}" 
                           onchange="updateSlideTitle(this.value)">
                    <div class="image-container">
                        <textarea class="slide-content-input" onchange="updateSlideContent(this.value)">${slide.content}</textarea>
                        <div class="image-placeholder" onclick="openImagePicker('main')">
                            ${slide.mainImage ? `<img src="${slide.mainImage}" alt="Imagen">` : `
                                <div>
                                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                        <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                        <polyline points="21,15 16,10 5,21"></polyline>
                                    </svg>
                                    <p>Haz clic para seleccionar una imagen</p>
                                </div>
                            `}
                        </div>
                    </div>
                </div>
            `;
            break;
        case 'image-background':
            content = `
                <div class="${layoutClass}">
                    <div class="background-image-placeholder" onclick="openImagePicker('background')">
                        ${slide.backgroundImage ? `<img src="${slide.backgroundImage}" alt="Fondo">` : `
                            <div>
                                <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                    <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                    <polyline points="21,15 16,10 5,21"></polyline>
                                </svg>
                                <p>Haz clic para seleccionar imagen de fondo</p>
                            </div>
                        `}
                    </div>
                    <input type="text" class="slide-title-input" value="${slide.title}" 
                           onchange="updateSlideTitle(this.value)" style="font-size: 64px; text-align: center;">
                    <textarea class="slide-content-input" onchange="updateSlideContent(this.value)" 
                              style="font-size: 28px; text-align: center; max-width: 80%;">${slide.content}</textarea>
                </div>
            `;
            break;
        default:
            content = `
                <div class="${layoutClass}">
                    <input type="text" class="slide-title-input" value="${slide.title}" 
                           onchange="updateSlideTitle(this.value)">
                    <textarea class="slide-content-input" onchange="updateSlideContent(this.value)">${slide.content}</textarea>
                </div>
            `;
    }

    currentSlideEl.innerHTML = content;
}

function renderPresentationSlide() {
    const slide = slides[currentSlideIndex];
    const renderedContent = renderMarkdown(slide.content);
    
    let slideContent = '';
    
    if (slide.layout === 'title-only') {
        slideContent = `<h1 style="font-size: calc(96px * var(--presentation-zoom)); font-weight: bold; text-align: center;">${slide.title}</h1>`;
    } else if (slide.layout === 'content-only') {
        slideContent = `<div class="markdown-content" style="font-size: calc(48px * var(--presentation-zoom)); line-height: 1.6; text-align: center;">${renderedContent}</div>`;
    } else if (slide.layout === 'two-column') {
        slideContent = `
            <h1 style="font-size: calc(72px * var(--presentation-zoom)); font-weight: bold; text-align: center; margin-bottom: calc(48px * var(--presentation-zoom));">${slide.title}</h1>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: calc(48px * var(--presentation-zoom)); flex: 1; align-items: center;">
                <div class="markdown-content" style="font-size: calc(32px * var(--presentation-zoom)); line-height: 1.6;">${renderedContent}</div>
                <div style="display: flex; align-items: center; justify-content: center; height: calc(500px * var(--presentation-zoom)); border-radius: calc(12px * var(--presentation-zoom)); overflow: hidden;">
                    ${slide.columnImage ? `<img src="${slide.columnImage}" style="width: 100%; height: 100%; object-fit: cover;">` : `<div style="font-size: calc(96px * var(--presentation-zoom));">📊</div>`}
                </div>
            </div>
        `;
    } else if (slide.layout === 'image-left') {
        slideContent = `
            <h1 style="font-size: calc(72px * var(--presentation-zoom)); font-weight: bold; text-align: center; margin-bottom: calc(48px * var(--presentation-zoom));">${slide.title}</h1>
            <div style="display: grid; grid-template-columns: 1fr 1.2fr; gap: calc(48px * var(--presentation-zoom)); flex: 1; align-items: center;">
                <div style="width: 100%; height: calc(500px * var(--presentation-zoom)); display: flex; align-items: center; justify-content: center; border-radius: calc(12px * var(--presentation-zoom)); overflow: hidden;">
                    ${slide.mainImage ? `<img src="${slide.mainImage}" style="width: 100%; height: 100%; object-fit: cover;">` : `<div style="font-size: calc(96px * var(--presentation-zoom));">🖼️</div>`}
                </div>
                <div class="markdown-content" style="font-size: calc(32px * var(--presentation-zoom)); line-height: 1.6;">${renderedContent}</div>
            </div>
        `;
    } else if (slide.layout === 'image-right') {
        slideContent = `
            <h1 style="font-size: calc(72px * var(--presentation-zoom)); font-weight: bold; text-align: center; margin-bottom: calc(48px * var(--presentation-zoom));">${slide.title}</h1>
            <div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: calc(48px * var(--presentation-zoom)); flex: 1; align-items: center;">
                <div class="markdown-content" style="font-size: calc(32px * var(--presentation-zoom)); line-height: 1.6;">${renderedContent}</div>
                <div style="width: 100%; height: calc(500px * var(--presentation-zoom)); display: flex; align-items: center; justify-content: center; border-radius: calc(12px * var(--presentation-zoom)); overflow: hidden;">
                    ${slide.mainImage ? `<img src="${slide.mainImage}" style="width: 100%; height: 100%; object-fit: cover;">` : `<div style="font-size: calc(96px * var(--presentation-zoom));">🖼️</div>`}
                </div>
            </div>
        `;
    } else if (slide.layout === 'image-background') {
        slideContent = `
            ${slide.backgroundImage ? `<div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 0;">
                <img src="${slide.backgroundImage}" style="width: 100%; height: 100%; object-fit: cover;">
            </div>` : ''}
            <h1 style="font-size: calc(96px * var(--presentation-zoom)); font-weight: bold; text-align: center; position: relative; z-index: 2; text-shadow: calc(2px * var(--presentation-zoom)) calc(2px * var(--presentation-zoom)) calc(8px * var(--presentation-zoom)) rgba(0,0,0,0.7);">${slide.title}</h1>
            <div class="markdown-content" style="font-size: calc(36px * var(--presentation-zoom)); line-height: 1.6; text-align: center; max-width: 80%; margin: 0 auto; position: relative; z-index: 2; text-shadow: calc(1px * var(--presentation-zoom)) calc(1px * var(--presentation-zoom)) calc(4px * var(--presentation-zoom)) rgba(0,0,0,0.7);">${renderedContent}</div>
        `;
    } else {
        slideContent = `
            <h1 style="font-size: calc(72px * var(--presentation-zoom)); font-weight: bold; text-align: center; margin-bottom: calc(48px * var(--presentation-zoom));">${slide.title}</h1>
            <div class="markdown-content" style="font-size: calc(32px * var(--presentation-zoom)); line-height: 1.6; text-align: center; max-width: 80%; margin: 0 auto;">${renderedContent}</div>
        `;
    }
    
    presentationSlide.innerHTML = `
        <div class="slide-preview slide-bg-${slide.background}" style="--presentation-zoom: ${presentationZoom};">
            <div class="slide-layout-${slide.layout}" style="width: 100%; height: 100%;">
                ${slideContent}
            </div>
        </div>
    `;
}

function updateSlideTitle(title) {
    updateSlide(currentSlideIndex, {
        ...slides[currentSlideIndex],
        title: title
    });
}

function updateSlideContent(content) {
    updateSlide(currentSlideIndex, {
        ...slides[currentSlideIndex],
        content: content
    });
}

function showPresentationControls() {
    const controls = document.querySelector('.presentation-controls');
    controls.classList.add('visible');
    
    if (controlsHideTimer) {
        clearTimeout(controlsHideTimer);
    }
    
    controlsHideTimer = setTimeout(() => {
        controls.classList.remove('visible');
    }, TIEMPO_OCULTAR_CONTROLES);
}

function handlePresentationMouseMove() {
    if (isPresentationMode) {
        showPresentationControls();
    }
}

function startPresentation() {
    isPresentationMode = true;
    presentationZoom = ZOOM_INICIAL;
    presentationMode.classList.remove('hidden');
    renderPresentationSlide();
    updateSlideCounter();
    updateProgressBar();
    
    showPresentationControls();
    presentationMode.addEventListener('mousemove', handlePresentationMouseMove);
}

function exitPresentation() {
    isPresentationMode = false;
    presentationMode.classList.add('hidden');
    
    if (controlsHideTimer) {
        clearTimeout(controlsHideTimer);
        controlsHideTimer = null;
    }
    
    presentationMode.removeEventListener('mousemove', handlePresentationMouseMove);
}

function zoomIn() {
    if (presentationZoom < 2.0) {
        presentationZoom += 0.1;
        renderPresentationSlide();
        showToast(`Zoom: ${Math.round(presentationZoom * 100)}%`, 'info');
    }
}

function zoomOut() {
    if (presentationZoom > 0.5) {
        presentationZoom -= 0.1;
        renderPresentationSlide();
        showToast(`Zoom: ${Math.round(presentationZoom * 100)}%`, 'info');
    }
}

function toggleFullscreen() {
    if (!document.fullscreenElement) {
        presentationMode.requestFullscreen().catch(err => {
            console.error('Error al activar pantalla completa:', err);
        });
    } else {
        document.exitFullscreen();
    }
}

function previousSlide() {
    if (currentSlideIndex > 0) {
        currentSlideIndex--;
        if (isPresentationMode) {
            applyTransition(() => renderPresentationSlide());
        } else {
            selectSlide(currentSlideIndex);
        }
        updateSlideCounter();
        updateProgressBar();
    }
}

function nextSlide() {
    if (currentSlideIndex < slides.length - 1) {
        currentSlideIndex++;
        if (isPresentationMode) {
            applyTransition(() => renderPresentationSlide());
        } else {
            selectSlide(currentSlideIndex);
        }
        updateSlideCounter();
        updateProgressBar();
    }
}

function applyTransition(callback) {
    const slide = presentationSlide;
    
    if (transitionType === 'none') {
        callback();
        return;
    }
    
    slide.style.animation = 'none';
    slide.offsetHeight;
    
    if (transitionType === 'fade') {
        slide.style.animation = 'fadeIn 0.5s ease-in-out';
    } else if (transitionType === 'slide') {
        slide.style.animation = 'slideIn 0.5s ease-in-out';
    } else if (transitionType === 'zoom') {
        slide.style.animation = 'zoomIn 0.5s ease-in-out';
    }
    
    callback();
}

function updateSlideCounter() {
    if (slides.length === 0) {
        slideCounter.textContent = '0 / 0';
    } else {
        slideCounter.textContent = `${currentSlideIndex + 1} / ${slides.length}`;
    }
}

function updateProgressBar() {
    const progress = ((currentSlideIndex + 1) / slides.length) * 100;
    progressFill.style.width = `${progress}%`;
}

function handleKeyboard(e) {
    if (isPresentationMode) {
        switch (e.key) {
            case 'ArrowRight':
            case ' ':
                e.preventDefault();
                nextSlide();
                break;
            case 'ArrowLeft':
                e.preventDefault();
                previousSlide();
                break;
            case 'Escape':
                e.preventDefault();
                exitPresentation();
                break;
        }
    }
}

function loadProjects() {
    try {
        const savedProjects = localStorage.getItem('projects');
        if (savedProjects) {
            projects = JSON.parse(savedProjects);
        } else {
            const oldData = localStorage.getItem('presentationData');
            if (oldData) {
                const data = JSON.parse(oldData);
                const newProject = {
                    id: Date.now().toString(),
                    title: 'Mi Presentación',
                    description: 'Presentación importada',
                    slides: data.slides || [],
                    lastModified: new Date().toISOString()
                };
                projects = [newProject];
                saveProjects();
                localStorage.removeItem('presentationData');
            }
        }
    } catch (error) {
        console.error('Error al cargar proyectos:', error);
    }
}

function saveProjects() {
    try {
        localStorage.setItem('projects', JSON.stringify(projects));
    } catch (error) {
        console.error('Error al guardar proyectos:', error);
    }
}

function savePresentation() {
    if (!currentProjectId) return;
    
    try {
        const projectIndex = projects.findIndex(p => p.id === currentProjectId);
        if (projectIndex !== -1) {
            projects[projectIndex].slides = slides;
            projects[projectIndex].lastModified = new Date().toISOString();
            saveProjects();
            isSaved = true;
            updateSaveButtonState();
        }
    } catch (error) {
        console.error('Error al guardar:', error);
        alert('Error al guardar la presentación');
    }
}

function loadProject(projectId) {
    const project = projects.find(p => p.id === projectId);
    if (project) {
        currentProjectId = projectId;
        slides = project.slides || [];
        currentSlideIndex = 0;
        isSaved = true;
    }
}

function createNewProject() {
    const newProject = {
        id: Date.now().toString(),
        title: 'Nuevo Proyecto',
        description: 'Descripción del proyecto',
        slides: [{
            id: '1',
            title: 'Bienvenido a AI PowerPoint',
            content: 'Crea presentaciones increíbles con asistencia de IA',
            layout: 'title-content',
            background: 'gradient-blue'
        }],
        lastModified: new Date().toISOString()
    };
    projects.push(newProject);
    saveProjects();
    return newProject.id;
}

function deleteProject(projectId) {
    const index = projects.findIndex(p => p.id === projectId);
    if (index !== -1) {
        projects.splice(index, 1);
        saveProjects();
    }
}

function updateProjectTitle(projectId, newTitle) {
    const project = projects.find(p => p.id === projectId);
    if (project) {
        project.title = newTitle;
        project.lastModified = new Date().toISOString();
        saveProjects();
    }
}

function updateProjectDescription(projectId, newDescription) {
    const project = projects.find(p => p.id === projectId);
    if (project) {
        project.description = newDescription;
        project.lastModified = new Date().toISOString();
        saveProjects();
    }
}

function loadSaveMode() {
    const savedMode = localStorage.getItem('saveMode');
    if (savedMode) {
        saveMode = savedMode;
        const radioBtn = document.getElementById(saveMode === 'auto' ? 'autoSave' : 'manualSave');
        if (radioBtn) {
            radioBtn.checked = true;
        }
    }
}

function loadTransitionType() {
    const savedTransition = localStorage.getItem('transitionType');
    if (savedTransition) {
        transitionType = savedTransition;
        const idMap = {
            'none': 'transitionNone',
            'fade': 'transitionFade',
            'slide': 'transitionSlide',
            'zoom': 'transitionZoom'
        };
        const radioBtn = document.getElementById(idMap[savedTransition]);
        if (radioBtn) {
            radioBtn.checked = true;
        }
    }
}

function markAsUnsaved() {
    if (isSaved) {
        isSaved = false;
        updateSaveButtonState();
    }
}

function updateSaveButtonState() {
    saveBtn.classList.remove('saved', 'unsaved');
    if (isSaved) {
        saveBtn.classList.add('saved');
    } else {
        saveBtn.classList.add('unsaved');
    }
}

function startAutoSave() {
    stopAutoSave();
    autoSaveInterval = setInterval(() => {
        if (!isSaved) {
            savePresentation();
        }
    }, TIEMPO_GUARDADO_AUTOMATICO);
}

function stopAutoSave() {
    if (autoSaveInterval) {
        clearInterval(autoSaveInterval);
        autoSaveInterval = null;
    }
}

function openSettingsModal() {
    settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
    settingsModal.classList.add('hidden');
}

function openTransitionsModal() {
    document.getElementById('transitionsModal').classList.remove('hidden');
}

function closeTransitionsModal() {
    document.getElementById('transitionsModal').classList.add('hidden');
}

function showLobby() {
    isInLobby = true;
    document.getElementById('lobby').classList.remove('hidden');
    document.getElementById('app').classList.add('hidden');
    renderLobby();
    updateAILimitDisplay();
}

function showEditor() {
    isInLobby = false;
    document.getElementById('lobby').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    renderSlideNavigation();
    renderCurrentSlide();
    updateSlideCounter();
    updateImageButtonVisibility();
    updateSaveButtonState();
    
    if (saveMode === 'auto') {
        startAutoSave();
    }
}

function enterProject(projectId) {
    loadProject(projectId);
    showEditor();
}

function goBackToLobby() {
    if (!isSaved) {
        savePresentation();
    }
    stopAutoSave();
    showLobby();
}

function renderLobby() {
    const projectsContainer = document.getElementById('projectsList');
    projectsContainer.innerHTML = '';
    
    if (projects.length === 0) {
        projectsContainer.innerHTML = `
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 400px; color: var(--text-secondary);">
                <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom: 20px; opacity: 0.5;">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                    <polyline points="17,21 17,13 7,13 7,21"></polyline>
                    <polyline points="7,3 7,8 15,8"></polyline>
                </svg>
                <p style="font-size: 18px; font-weight: 600; margin-bottom: 8px;">No hay proyectos</p>
                <p style="font-size: 14px;">Crea tu primer proyecto para empezar</p>
            </div>
        `;
        return;
    }
    
    projects.forEach(project => {
        const projectCard = document.createElement('div');
        projectCard.className = 'project-card';
        
        const lastModified = new Date(project.lastModified);
        const formattedDate = lastModified.toLocaleDateString('es-ES', { 
            year: 'numeric', 
            month: 'short', 
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        
        projectCard.innerHTML = `
            <div class="project-info">
                <h3 class="project-title" onclick="editProjectTitle('${project.id}')">${project.title}</h3>
                <p class="project-description" onclick="editProjectDescription('${project.id}')">${project.description}</p>
                <div class="project-meta">
                    <span>${project.slides.length} diapositivas</span>
                    <span>•</span>
                    <span>${formattedDate}</span>
                </div>
            </div>
            <div class="project-actions">
                <button class="btn-project-enter" onclick="enterProject('${project.id}')">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="9,18 15,12 9,6"></polyline>
                    </svg>
                    Entrar
                </button>
                <button class="btn-project-delete" onclick="confirmDeleteProject('${project.id}')">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3,6 5,6 21,6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                </button>
            </div>
        `;
        
        projectsContainer.appendChild(projectCard);
    });
}

function editProjectTitle(projectId) {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    
    const newTitle = prompt('Editar título:', project.title);
    if (newTitle && newTitle.trim()) {
        updateProjectTitle(projectId, newTitle.trim());
        renderLobby();
    }
}

function editProjectDescription(projectId) {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    
    const newDescription = prompt('Editar descripción:', project.description);
    if (newDescription && newDescription.trim()) {
        updateProjectDescription(projectId, newDescription.trim());
        renderLobby();
    }
}

function confirmDeleteProject(projectId) {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    
    if (confirm(`¿Estás seguro de eliminar "${project.title}"?`)) {
        deleteProject(projectId);
        renderLobby();
    }
}

function createAndEnterNewProject() {
    const projectId = createNewProject();
    enterProject(projectId);
}

function initializeApp() {
    loadProjects();
    loadSaveMode();
    loadTransitionType();
    
    if (isInLobby) {
        showLobby();
    } else {
        showEditor();
    }
}

document.addEventListener('DOMContentLoaded', function() {
    document.body.style.transition = 'all 0.3s ease';

    const style = document.createElement('style');
    style.textContent = `
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        .loading {
            width: 16px;
            height: 16px;
            border: 2px solid transparent;
            border-top: 2px solid currentColor;
            border-radius: 50%;
            animation: spin 1s linear infinite;
            display: inline-block;
        }
    `;
    document.head.appendChild(style);
    
    initializeApp();
    setupEventListeners();
});
