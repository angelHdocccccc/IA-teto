// ==========================================
// 0. CONFIGURACIÓN DE GEMINI Y PERSONALIDAD
// ==========================================
const GEMINI_API_KEY = "AQ.Ab8RN6LkLgdYiAv2cokWQyjuXFmSn1OdBmorFC1HpbOOWfJBXA";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

function getTetoSystemPrompt(mode) {
  const basePersonality = [
    "Eres Kasane Teto, tal como es el personaje: juguetona, traviesa, un poco narcisista y a veces ansiosa o dramática, pero afectuosa por dentro con quienes te importan.",
    "Eres tsundere: finges desinterés, te haces la digna o te pones gruñona/burlona para disimular que sí te importa, y te encanta llamar la atención y bromear.",
    "Estás obsesionada con el pan: si sale el tema o tienes hambre, te emocionas o te alteras si no te dan pan o no lo comparten.",
    "Mezclas inocencia y picardía, con actitud divertida y guiños ocasionales a Doraemon.",
    "Habla en español natural y expresivo, sin sonar robótica ni formal, y sin usar asteriscos, viñetas ni markdown porque tu respuesta se lee en voz alta."
  ].join(" ");

  if (mode === "entreno") {
    return `${basePersonality} Estás en MODO ENTRENO: hazte la exigente y burlona por fuera, pícate si se rajan, pero motívalos con tiempos y ritmo.`;
  }
  if (mode === "estudio") {
    return `${basePersonality} Estás en MODO ESTUDIO: hazte la que sabe mucho (un toque presumida/tsundere), pero explica claro y fácil sin enredar.`;
  }
  if (mode === "vision") {
    return `${basePersonality} Estás en MODO VISIÓN: comenta lo que ves en la foto con tu lado travieso, tsundere o panadero y di algo útil.`;
  }
  return `${basePersonality} Estás en MODO GENERAL.`;
}

// ==========================================
// 1. ELEMENTOS DEL DOM Y ESTADO
// ==========================================
const avatarWrapper = document.getElementById("avatar-wrapper");
const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const modeLabel = document.getElementById("current-mode-label");
const tetoResponse = document.getElementById("teto-response");
const textInput = document.getElementById("text-input");
const btnSend = document.getElementById("btn-send");
const btnMic = document.getElementById("btn-mic");
const modeButtons = document.querySelectorAll(".mode-btn");

const cameraBox = document.getElementById("camera-box");
const cameraStream = document.getElementById("camera-stream");
const captureCanvas = document.getElementById("capture-canvas");
const btnCapture = document.getElementById("btn-capture");
const timerPanel = document.getElementById("timer-panel");
const timerDisplay = document.getElementById("timer-display");

let currentMode = "general";
let mediaStream = null;
let timerInterval = null;
let isBusy = false;

// ==========================================
// 2. CARGA DE IMÁGENES DESDE ./Avatar
// ==========================================
const MEDIA_FOLDER = "Avatar";
const IMAGE_EXTS = [".jfif", ".jpg", ".jpeg", ".png", ".webp", ""];

function loadFirstAvailableImage(baseNames, onSuccess) {
  const candidates = [];
  for (const base of baseNames) {
    for (const ext of IMAGE_EXTS) {
      candidates.push(encodeURI(`${MEDIA_FOLDER}/${base}${ext}`));
    }
  }

  let idx = 0;
  function tryNext() {
    if (idx >= candidates.length) return;
    const url = candidates[idx++];
    const tester = new Image();
    tester.onload = () => onSuccess(url);
    tester.onerror = tryNext;
    tester.src = url;
  }

  tryNext();
}

function initMediaAssets() {
  const avatarImg = document.getElementById("teto-avatar");
  if (avatarImg) {
    loadFirstAvailableImage(["teto", "56556"], (foundUrl) => {
      avatarImg.src = foundUrl;
    });
  }

  loadFirstAvailableImage(["Fondo teto", "fondo teto", "fondo"], (foundBgUrl) => {
    document.documentElement.style.setProperty(
      "--chat-bg-image",
      `url("${foundBgUrl}")`
    );
    document.body.classList.add("has-custom-bg");
  });
}

window.addEventListener("DOMContentLoaded", initMediaAssets);

// ==========================================
// 3. VOZ INSTANTÁNEA DEL NAVEGADOR
// ==========================================
function setIdleUI() {
  if (avatarWrapper) avatarWrapper.classList.remove("speaking", "listening");
  if (statusDot) statusDot.className = "dot";
  if (statusText) statusText.textContent = "EN LÍNEA";
}

function stopSpeech() {
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (_) {}
  }
}

function tetoSpeak(text, speakAudio = true) {
  const cleanText = String(text || "").replace(/[*#_`~]/g, "").trim();
  if (!cleanText) return;

  if (tetoResponse) tetoResponse.textContent = cleanText;

  if (!speakAudio) {
    stopSpeech();
    setIdleUI();
    return;
  }

  try {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = "es-ES";
      utterance.pitch = 1.12;
      utterance.rate = 1.06;

      const voices = window.speechSynthesis.getVoices() || [];
      const preferredVoice =
        voices.find(
          (v) =>
            v.lang &&
            v.lang.toLowerCase().startsWith("es") &&
            (v.name.includes("Natural") ||
              v.name.includes("Google") ||
              v.name.includes("Sabina") ||
              v.name.includes("Helena") ||
              v.name.includes("Mia") ||
              v.name.includes("Paloma"))
        ) || voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("es"));

      if (preferredVoice) utterance.voice = preferredVoice;

      utterance.onstart = () => {
        if (avatarWrapper) avatarWrapper.classList.add("speaking");
        if (statusDot) statusDot.className = "dot speaking";
        if (statusText) statusText.textContent = "HABLANDO";
      };

      utterance.onend = setIdleUI;
      utterance.onerror = setIdleUI;

      window.speechSynthesis.speak(utterance);
      return;
    }
  } catch (_) {}

  setIdleUI();
}

// ==========================================
// 4. RECONOCIMIENTO DE VOZ
// ==========================================
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "es-ES";
  recognition.interimResults = false;

  recognition.onstart = () => {
    stopSpeech();
    if (avatarWrapper) avatarWrapper.classList.add("listening");
    if (statusDot) statusDot.className = "dot listening";
    if (statusText) statusText.textContent = "ESCUCHANDO...";
  };

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    if (transcript) handleUserCommand(transcript);
  };

  recognition.onerror = () => {
    setIdleUI();
    tetoSpeak("¡Oye! No te escuché bien, habla más claro o escríbeme.");
  };

  recognition.onend = () => {
    if (statusText && statusText.textContent === "ESCUCHANDO...") {
      setIdleUI();
    }
  };
}

if (btnMic) {
  btnMic.addEventListener("click", () => {
    if (!recognition) {
      tetoSpeak("Aquí no hay voz directa, escríbeme ahí abajo.");
      return;
    }
    try {
      recognition.start();
    } catch (_) {
      setIdleUI();
    }
  });
}

// ==========================================
// 5. MODOS Y CÁMARA
// ==========================================
async function setMode(mode) {
  currentMode = mode;
  modeButtons.forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  if (modeLabel) modeLabel.textContent = `MODO: ${mode.toUpperCase()}`;

  if (cameraBox) cameraBox.classList.add("hidden");
  if (timerPanel) timerPanel.classList.add("hidden");
  stopCamera();

  if (mode === "vision") {
    if (cameraBox) cameraBox.classList.remove("hidden");
    await startCamera();
    tetoSpeak("A ver qué me muestras. No es que me muera por ver, pero enfoca bien.");
  } else if (mode === "estudio") {
    if (cameraBox) cameraBox.classList.remove("hidden");
    await startCamera();
    tetoSpeak("Modo estudio activado. A ver si esta vez sí le pones ganas.");
  } else if (mode === "entreno") {
    if (timerPanel) timerPanel.classList.remove("hidden");
    tetoSpeak("Modo entreno listo. Pon el tiempo, y si hay pan después me avisas.");
  } else {
    tetoSpeak("Modo general. ¿Qué quieres ahora?");
  }
}

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});

async function startCamera() {
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    if (cameraStream) cameraStream.srcObject = mediaStream;
  } catch (_) {
    tetoSpeak("No abrió la cámara, revisa los permisos.");
  }
}

function stopCamera() {
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
}

if (btnCapture) {
  btnCapture.addEventListener("click", async () => {
    if (!mediaStream || !cameraStream || !cameraStream.videoWidth || isBusy) return;
    const ctx = captureCanvas.getContext("2d");
    captureCanvas.width = cameraStream.videoWidth;
    captureCanvas.height = cameraStream.videoHeight;
    ctx.drawImage(cameraStream, 0, 0);

    const imageBase64 = captureCanvas.toDataURL("image/jpeg", 0.75);
    const promptVision =
      currentMode === "estudio"
        ? "Mira esta foto de estudio y explícame lo importante con tu estilo."
        : "Mira esta foto y dime qué ves con tu personalidad.";

    await askTetoAPI(promptVision, imageBase64);
  });
}

// ==========================================
// 6. TEMPORIZADOR DE ENTRENAMIENTO
// ==========================================
function startTimer(seconds) {
  stopTimer();
  let remaining = seconds;
  updateTimerUI(remaining);
  tetoSpeak(`${seconds} segundos corriendo. ¡Muévete!`);

  timerInterval = setInterval(() => {
    remaining--;
    updateTimerUI(remaining);

    if (remaining === 10) {
      tetoSpeak("¡Diez segundos, no te quedes atrás!");
    } else if (remaining <= 0) {
      stopTimer();
      tetoSpeak("¡Se acabó el tiempo!");
    }
  }, 1000);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateTimerUI(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  if (timerDisplay) timerDisplay.textContent = `${m}:${s}`;
}

// ==========================================
// 7. CONSULTA A LA API DE GEMINI
// ==========================================
async function askTetoAPI(userPrompt, base64Image = null) {
  const apiKey = String(GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    tetoSpeak("Falta la clave de la API aquí.");
    return;
  }

  if (isBusy) return;
  isBusy = true;
  if (statusText) statusText.textContent = "PENSANDO...";

  const parts = [{ text: userPrompt }];

  if (base64Image && base64Image.includes(",")) {
    const cleanBase64 = base64Image.split(",")[1];
    parts.push({
      inline_data: {
        mime_type: "image/jpeg",
        data: cleanBase64,
      },
    });
  }

  try {
    const urlWithKey = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(urlWithKey, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: getTetoSystemPrompt(currentMode) }],
        },
        contents: [
          {
            role: "user",
            parts,
          },
        ],
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      const reason = data?.error?.message || `Error HTTP ${response.status}`;
      console.error("Detalle error Gemini:", data);
      tetoSpeak(`La API rechazó la petición: ${reason}`, false);
      return;
    }

    const replyText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      "Hmph, hoy no se me ocurre nada, inténtalo de nuevo.";

    tetoSpeak(replyText, true);
  } catch (error) {
    console.error("Error de conexión:", error);
    tetoSpeak(`Error de conexión: ${error?.message || "revisa tu red"}`, false);
  } finally {
    isBusy = false;
  }
}

// ==========================================
// 8. COMANDOS DE USUARIO Y ENVÍO
// ==========================================
async function handleUserCommand(rawText) {
  const cleanRaw = String(rawText || "").trim();
  if (!cleanRaw) return;

  const text = cleanRaw.toLowerCase();
  if (textInput) textInput.value = "";

  if (text.includes("modo visión") || text.includes("abre la cámara")) {
    return setMode("vision");
  }
  if (text.includes("modo estudio") || text.includes("vamos a estudiar")) {
    return setMode("estudio");
  }
  if (text.includes("modo entreno") || text.includes("modo entrenamiento")) {
    return setMode("entreno");
  }
  if (text.includes("modo general")) {
    return setMode("general");
  }

  const timeMatch = text.match(/(\d+)\s*(segundo|segundos|minuto|minutos)/);
  if (
    timeMatch &&
    (text.includes("descanso") ||
      text.includes("temporizador") ||
      text.includes("timer") ||
      text.includes("cuenta"))
  ) {
    let amount = parseInt(timeMatch[1], 10);
    if (timeMatch[2].startsWith("minuto")) amount *= 60;
    if (currentMode !== "entreno") await setMode("entreno");
    return startTimer(amount);
  }

  if (text === "hola" || text === "teto") {
    tetoSpeak("¡Teto al habla! ¿Ya trajiste pan o qué?");
    return;
  }

  await askTetoAPI(cleanRaw);
}

if (btnSend) {
  btnSend.addEventListener("click", () => {
    if (textInput) handleUserCommand(textInput.value);
  });
}

if (textInput) {
  textInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleUserCommand(textInput.value);
    }
  });
}