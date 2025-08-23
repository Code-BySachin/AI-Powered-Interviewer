const express = require('express');
const { GoogleGenAI } = require('@google/genai');
const cors = require('cors');
const dotenv = require('dotenv');
dotenv.config()
const app = express();
const port = process.env.PORT;

// Middleware
app.use(cors());
app.use(express.json());

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY});

// Interview state storage (in-memory for simplicity, use DB in production)
const interviews = new Map();

// Start interview endpoint
app.post('/api/interview/start', async (req, res) => {
    try {
        const { topic, difficulty } = req.body;
        const interviewId = Date.now().toString();
        
        const prompt = `You are a technical interviewer conducting a ${difficulty} level interview about ${topic}. 
        Start by greeting the candidate and asking your first question. Keep your responses concise and focused on technical assessment.`;
        
        const response = await ai.models.generateContent({
            model: "gemini-2.0-flash",
            contents: prompt,
        });
        
        const interviewState = {
            id: interviewId,
            topic,
            difficulty,
            currentQuestion: response.text,
            conversationHistory: [
                { role: 'user', parts: [{ text: prompt }] },
                { role: 'model', parts: [{ text: response.text }] }
            ],
            questionsAsked: 1,
            evaluation: []
        };
        
        interviews.set(interviewId, interviewState);
        
        res.status(200).json({
            interviewId,
            response: response.text
        });
    } catch (error) {
        console.error('Error starting interview:', error);
        res.status(500).json({ error: 'Failed to start interview' });
    }
});

// Evaluate answer endpoint
app.post('/api/interview/evaluate', async (req, res) => {
    try {
        const { interviewId, answer } = req.body;
        const interview = interviews.get(interviewId);
        
        if (!interview) {
            return res.status(404).json({ error: 'Interview not found' });
        }
        
        const prompt = `The candidate was asked: "${interview.currentQuestion}". 
        They responded with: "${answer}". 
        As the technical interviewer, provide brief feedback on this answer (1-2 sentences) and then ask the next ${interview.difficulty} level question about ${interview.topic}.`;
        
        const response = await ai.models.generateContent({
            model: "gemini-2.0-flash",
            contents: [...interview.conversationHistory, { role: 'user', parts: [{ text: prompt }] }],
        });
        
        const responseText = response.text;
        interview.currentQuestion = extractCurrentQuestion(responseText);
        interview.evaluation.push({
            question: interview.currentQuestion,
            answer,
            feedback: extractFeedback(responseText)
        });
        interview.questionsAsked++;
        interview.conversationHistory.push(
            { role: 'user', parts: [{ text: prompt }] },
            { role: 'model', parts: [{ text: responseText }] }
        );
        
        res.status(200).json({
            response: responseText,
            questionsAsked: interview.questionsAsked
        });
    } catch (error) {
        console.error('Error evaluating answer:', error);
        res.status(500).json({ error: 'Failed to evaluate answer' });
    }
});

// Next question endpoint
app.post('/api/interview/next', async (req, res) => {
    try {
        const { interviewId } = req.body;
        const interview = interviews.get(interviewId);
        
        if (!interview) {
            return res.status(404).json({ error: 'Interview not found' });
        }
        
        const prompt = `Ask the next ${interview.difficulty} level question about ${interview.topic} in the technical interview. 
        Keep it concise and relevant to the topic.`;
        
        const response = await ai.models.generateContent({
            model: "gemini-2.0-flash",
            contents: [...interview.conversationHistory, { role: 'user', parts: [{ text: prompt }] }],
        });
        
        interview.currentQuestion = response.text;
        interview.questionsAsked++;
        interview.conversationHistory.push(
            { role: 'user', parts: [{ text: prompt }] },
            { role: 'model', parts: [{ text: response.text }] }
        );
        
        res.status(200).json({
            response: response.text,
            questionsAsked: interview.questionsAsked
        });
    } catch (error) {
        console.error('Error getting next question:', error);
        res.status(500).json({ error: 'Failed to get next question' });
    }
});

// End interview endpoint
app.post('/api/interview/end', async (req, res) => {
    try {
        const { interviewId } = req.body;
        const interview = interviews.get(interviewId);
        
        if (!interview) {
            return res.status(404).json({ error: 'Interview not found' });
        }

        const answeredQuestions = interview.evaluation.filter((item)=> item.answer && item.answer.trim().length>0)
        if (answeredQuestions.length===0) {
            return res.status(200).json({
                summary: 'No answers provided. No feedback available.'
            });
        }
        const prompt = `Generate a summary and evaluation of the technical interview about ${interview.topic} at ${interview.difficulty} level. 
        The interview included these Q&A pairs: ${JSON.stringify(interview.evaluation)}.
        Provide a concise overall assessment (3-4 sentences) and a list of key strengths and areas for improvement.`;
        
        const response = await ai.models.generateContent({
            model: "gemini-2.0-flash",
            contents: [...interview.conversationHistory, { role: 'user', parts: [{ text: prompt }] }],
        });
        
        res.status(200).json({
            summary: response.text
        });
    } catch (error) {
        console.error('Error ending interview:', error);
        res.status(500).json({ error: 'Failed to generate summary' });
    }
});

// Helper functions
function extractCurrentQuestion(fullResponse) {
    const sentences = fullResponse.split('\n').filter(s => s.trim().length > 0);
    for (let i = sentences.length - 1; i >= 0; i--) {
        if (sentences[i].trim().endsWith('?')) {
            return sentences[i];
        }
    }
    return sentences[sentences.length - 1];
}

function extractFeedback(fullResponse) {
    const sentences = fullResponse.split('\n').filter(s => s.trim().length > 0);
    for (let i = 0; i < sentences.length; i++) {
        if (sentences[i].trim().endsWith('?')) {
            return sentences.slice(0, i).join(' ');
        }
    }
    return fullResponse;
}

app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
});
