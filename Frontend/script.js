// DOM Elements
const topicSelect = document.getElementById('topic-select');
const difficultySelect = document.getElementById('difficulty');
const startBtn = document.getElementById('start-btn');
const speakBtn = document.getElementById('speak-btn');
const nextBtn = document.getElementById('next-btn');
const endBtn = document.getElementById('end-btn');
const restartBtn = document.getElementById('restart-btn');
const conversation = document.getElementById('conversation');
const statusEl = document.getElementById('status');
const summaryEl = document.getElementById('summary');
const setupPanel = document.querySelector('.setup-panel');
const interviewPanel = document.querySelector('.interview-panel');
const resultPanel = document.querySelector('.result-panel');

// App State
let interviewState = {
    topic: '',
    difficulty: '',
    currentQuestion: '',
    questionsAsked: 0
};

let currentInterviewId = null;

// Speech Recognition
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;
let isListening = false;
let speechTimeout;
let finalTranscriptBuffer = '';

// Speech Synthesis
const synth = window.speechSynthesis;
let currentUtterance = null;

// Initialize the app
function init() {
    if (SpeechRecognition) {
        recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        
        recognition.onresult = handleSpeechResult;
        recognition.onerror = handleSpeechError;
        recognition.onspeechend = handleSpeechEnd;
        recognition.onend = handleRecognitionEnd;
    } else {
        speakBtn.disabled = true;
        speakBtn.title = 'Speech recognition not supported in this browser';
    }
    
    setupEventListeners();
}

function setupEventListeners() {
    startBtn.addEventListener('click', startInterview);
    speakBtn.addEventListener('click', toggleSpeechRecognition);
    nextBtn.addEventListener('click', getNextQuestion);
    endBtn.addEventListener('click', endInterview);
    restartBtn.addEventListener('click', resetApp);
}

async function startInterview() {
    interviewState.topic = topicSelect.value;
    interviewState.difficulty = difficultySelect.value;
    
    setupPanel.classList.add('hidden');
    interviewPanel.classList.remove('hidden');
    statusEl.textContent = 'Preparing first question...';
    speakBtn.disabled = true;
    
    try {
        const response = await fetch('https://ai-powered-interviewer.onrender.com/api/interview/start', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                topic: interviewState.topic,
                difficulty: interviewState.difficulty
            })
        });
        
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to start interview');
        
        currentInterviewId = data.interviewId;
        interviewState.currentQuestion = data.response;
        addMessage(data.response, 'assistant');
        speakText(data.response);
        statusEl.textContent = 'Interview started. Click the microphone to answer.';
        speakBtn.disabled = false;
    } catch (error) {
        console.error('Error starting interview:', error);
        statusEl.textContent = 'Error starting interview: ' + error.message;
    }
}

function toggleSpeechRecognition() {
    if (!recognition) {
        alert('Speech recognition is not supported in your browser. Please type your answers instead.');
        return;
    }
    
    if (isListening) {
        stopListening();
    } else {
        startListening();
    }
}

function startListening() {
    isListening = true;
    finalTranscriptBuffer = '';
    speakBtn.innerHTML = '<span class="icon">🔴</span> Listening...';
    speakBtn.classList.add('active');
    statusEl.textContent = 'Listening... (5 seconds of silence will submit)';
    recognition.start();
}

function stopListening() {
    isListening = false;
    speakBtn.innerHTML = '<span class="icon">🎤</span> Answer';
    speakBtn.classList.remove('active');
    clearTimeout(speechTimeout);
    
    try {
        recognition.stop();
    } catch (e) {
        console.log('Recognition already stopped');
    }
}

function handleSpeechResult(event) {
    clearTimeout(speechTimeout);
    
    // Only process final results, ignore interim
    for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
            finalTranscriptBuffer += event.results[i][0].transcript;
        }
    }
    
    // Restart timeout after each speech segment
    speechTimeout = setTimeout(() => {
        if (finalTranscriptBuffer.trim().length > 0) {
            addMessage(finalTranscriptBuffer, 'user');
            evaluateAnswer(finalTranscriptBuffer);
        }
        stopListening();
    }, 5000); // 5 seconds of silence
}

function handleSpeechEnd() {
    // No action needed - handled by timeout
}

function handleRecognitionEnd() {
    if (isListening) {
        recognition.start();
    }
}

function handleSpeechError(event) {
    console.error('Speech recognition error:', event.error);
    statusEl.textContent = 'Error: ' + event.error;
    stopListening();
}

async function evaluateAnswer(answer) {
    statusEl.textContent = 'Evaluating your answer...';
    speakBtn.disabled = true;
    
    try {
        // const response = await fetch('http://localhost:3000/api/interview/evaluate', {
        const response = await fetch('https://ai-powered-interviewer.onrender.com/api/interview/evaluate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                interviewId: currentInterviewId,
                answer: answer
            })
        });
        
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to evaluate answer');
        
        interviewState.currentQuestion = extractCurrentQuestion(data.response);
        addMessage(data.response, 'assistant');
        speakText(data.response);
        
        interviewState.questionsAsked = data.questionsAsked;
        if (interviewState.questionsAsked >= 5) {
            statusEl.textContent = 'Final question answered. You can end the interview.';
            nextBtn.disabled = true;
        } else {
            statusEl.textContent = 'Click the microphone to answer or "Next Question" to skip.';
            speakBtn.disabled = false;
        }
    } catch (error) {
        console.error('Error evaluating answer:', error);
        statusEl.textContent = 'Error evaluating answer: ' + error.message;
    }
}

async function getNextQuestion() {
    statusEl.textContent = 'Getting next question...';
    speakBtn.disabled = true;
    
    try {
        const response = await fetch('https://ai-powered-interviewer.onrender.com/api/interview/next', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                interviewId: currentInterviewId
            })
        });
        
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to get next question');
        
        interviewState.currentQuestion = data.response;
        addMessage(data.response, 'assistant');
        speakText(data.response);
        
        interviewState.questionsAsked = data.questionsAsked;
        if (interviewState.questionsAsked >= 5) {
            statusEl.textContent = 'Final question answered. You can end the interview.';
            nextBtn.disabled = true;
        } else {
            statusEl.textContent = 'Click the microphone to answer.';
            speakBtn.disabled = false;
        }
    } catch (error) {
        console.error('Error getting next question:', error);
        statusEl.textContent = 'Error getting next question: ' + error.message;
    }
}

async function endInterview() {
    // Stop any ongoing speech immediately
    if (synth.speaking) {
        synth.cancel();
    }
    
    // Stop listening if active
    if (isListening) {
        stopListening();
    }
    
    statusEl.textContent = 'Generating interview summary...';
    
    try {
        const response = await fetch('https://ai-powered-interviewer.onrender.com/api/interview/end', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                interviewId: currentInterviewId
            })
        });
        
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to generate summary');
        
        interviewPanel.classList.add('hidden');
        resultPanel.classList.remove('hidden');
        summaryEl.innerHTML = formatSummary(data.summary);
    } catch (error) {
        console.error('Error ending interview:', error);
        summaryEl.textContent = 'Error generating summary: ' + error.message;
    }
}

function resetApp() {
    // Stop any ongoing speech
    if (synth.speaking) {
        synth.cancel();
    }
    
    interviewState = {
        topic: '',
        difficulty: '',
        currentQuestion: '',
        questionsAsked: 0
    };
    
    currentInterviewId = null;
    conversation.innerHTML = '';
    resultPanel.classList.add('hidden');
    setupPanel.classList.remove('hidden');
    nextBtn.disabled = false;
    statusEl.textContent = '';
}

function addMessage(text, sender) {
    const messageDiv = document.createElement('div');
    messageDiv.classList.add('message', `${sender}-message`);
    messageDiv.textContent = text;
    conversation.appendChild(messageDiv);
    conversation.scrollTop = conversation.scrollHeight;
}

function speakText(text) {
    // Stop any ongoing speech
    if (synth.speaking) {
        synth.cancel();
    }
    
    currentUtterance = new SpeechSynthesisUtterance(text);
    currentUtterance.rate = 1.0;
    currentUtterance.pitch = 1.0;
    synth.speak(currentUtterance);
}

function extractCurrentQuestion(fullResponse) {
    const sentences = fullResponse.split('\n').filter(s => s.trim().length > 0);
    for (let i = sentences.length - 1; i >= 0; i--) {
        if (sentences[i].trim().endsWith('?')) {
            return sentences[i];
        }
    }
    return sentences[sentences.length - 1];
}

function formatSummary(summaryText) {
    return summaryText
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/- (.*?)(\n|$)/g, '<li>$1</li>')
        .replace(/\n/g, '<br>');
}

window.addEventListener('load', init);