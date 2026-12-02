import { ParsedWord } from "@/utils/ocrService";
import { Word } from "@/types/Word";
import { QuizMode } from "@/utils/generateQuiz";

export function getGeminiApiKey(): string {
  return process.env.EXPO_PUBLIC_GEMINI_API_KEY || "";
}

// Reliable candidate models according to gemini-flash-integration skill
const CANDIDATE_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

export interface GeminiImageAnalysisResult {
  words: ParsedWord[];
  rawText?: string;
  questionAnalysis?: string; // If image is a test question or problem, the AI solution & explanation
  isQuizProblem?: boolean;
}

export interface AiQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  type: "multiple" | "input";
  isAiGenerated: boolean;
}

/**
 * Call Gemini API with automatic candidate model fallback and JSON parsing
 */
async function callGeminiApi(
  prompt: string,
  base64Image?: string,
  onProgress?: (msg: string) => void
): Promise<any> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("EXPO_PUBLIC_GEMINI_API_KEY sozlanmagan");
  }

  const cleanBase64 = base64Image
    ? base64Image.replace(/^data:image\/[a-zA-Z]+;base64,/, "")
    : undefined;

  let lastError: any = null;

  for (const model of CANDIDATE_MODELS) {
    try {
      if (onProgress) {
        onProgress(`Gemini AI (${model}) tahlil qilmoqda...`);
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      const parts: any[] = [{ text: prompt }];

      if (cleanBase64) {
        parts.push({
          inline_data: {
            mime_type: "image/jpeg",
            data: cleanBase64,
          },
        });
      }

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.warn(`Gemini model ${model} HTTP ${response.status}:`, errorText);
        lastError = new Error(`HTTP ${response.status}: ${errorText}`);
        continue;
      }

      const data = await response.json();
      const responseParts = data.candidates?.[0]?.content?.parts || [];
      const textPart = responseParts.find((p: any) => p.text)?.text;

      if (textPart) {
        // Strip markdown code fences if present
        const cleanedJson = textPart
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();
        return JSON.parse(cleanedJson);
      }
    } catch (err: any) {
      console.warn(`Model ${model} execution error:`, err);
      lastError = err;
    }
  }

  throw lastError || new Error("Gemini AI xizmatiga ulanib bo'lmadi");
}

/**
 * 1. AI CAMERA ANALYZER:
 * Analyzes an image with Gemini Vision.
 * Detects whether the photo is:
 * a) A list of vocabulary words / dictionary notes / book page -> extracts words, phonetic transcription, and translations into target language.
 * b) A test question / quiz problem / exercise -> solves the question, explains the right answer, AND extracts key vocabulary words!
 */
export async function analyzeImageWithGemini(
  base64Image: string,
  mode: string = "uz-en",
  onProgress?: (msg: string) => void
): Promise<GeminiImageAnalysisResult> {
  const [fromLang, toLang] = mode.split("-");
  const langMap: Record<string, string> = {
    uz: "Uzbek (O'zbek)",
    en: "English",
    ru: "Russian (Русский)",
  };

  const fromName = langMap[fromLang] || "English";
  const toName = langMap[toLang] || "Uzbek";

  const prompt = `You are an expert bilingual vocabulary analyzer and language tutor.
Analyze this image thoroughly:
1. Check if the image contains:
   A) A vocabulary list, words, handwritten or printed notes, or book text.
   B) A test question, quiz task, or multiple-choice exercise (e.g. grammar question, comprehension, fill-in-the-blank).
2. If it is a test question or quiz:
   - Identify the correct answer to the question.
   - Provide a clear, helpful explanation in ${toName} (or Uzbek if toLang is Uzbek) explaining WHY that answer is correct.
   - Also extract all key words/vocabulary present in the question and options so the user can save them.
3. Extract each vocabulary item with:
   - "word": the source word in ${fromName} (or the main term)
   - "pronunciation": phonetic transcription (e.g. [ˈæpl]) if applicable, or null
   - "translation": accurate, natural translation in ${toName}
4. Return ONLY a valid JSON object matching this schema:
{
  "isQuizProblem": true/false,
  "questionAnalysis": "If this image has a test question or task, write the solution and step-by-step explanation here in ${toName}. Otherwise null.",
  "rawText": "Brief summary of full readable text from the image",
  "words": [
    {
      "word": "string",
      "pronunciation": "string or null",
      "translation": "string"
    }
  ]
}`;

  const result = await callGeminiApi(prompt, base64Image, onProgress);

  const parsedWords: ParsedWord[] = (result?.words || []).map(
    (item: any, idx: number) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      word: String(item.word || "").trim(),
      pronunciation: item.pronunciation ? String(item.pronunciation).trim() : undefined,
      translation: String(item.translation || "").trim(),
      selected: true,
    })
  );

  return {
    words: parsedWords,
    rawText: result?.rawText,
    questionAnalysis: result?.questionAnalysis,
    isQuizProblem: Boolean(result?.isQuizProblem),
  };
}

/**
 * 2. AI QUIZ GENERATOR:
 * Uses Gemini to generate smart, contextual quiz questions.
 * Instead of simple 1-to-1 word pairs, it creates rich contextual questions,
 * multiple choice with smart distractors, and helpful explanations.
 */
export async function generateAiQuizQuestions(
  words: Word[],
  mode: QuizMode = "uz-en",
  count: number = 5,
  onProgress?: (msg: string) => void
): Promise<AiQuizQuestion[]> {
  const [fromLang, toLang] = mode.split("-");
  const langMap: Record<string, string> = {
    uz: "Uzbek (O'zbek)",
    en: "English",
    ru: "Russian (Русский)",
  };

  const fromName = langMap[fromLang] || "Uzbek";
  const toName = langMap[toLang] || "English";

  // Take sample words from the user's vocabulary
  const wordsSample = words
    .slice(0, 15)
    .map((w) => ({
      word: (w as any)[fromLang] || w.en || w.uz,
      translation: (w as any)[toLang] || w.uz || w.en,
    }))
    .filter((w) => w.word && w.translation);

  const wordsContext =
    wordsSample.length > 0
      ? `Here are vocabulary words from the user's saved dictionary:\n${JSON.stringify(
          wordsSample
        )}`
      : `The user wants to practice ${fromName} -> ${toName} vocabulary.`;

  const prompt = `You are a creative and effective language quiz master.
Create ${count} high-quality quiz questions to test ${fromName} to ${toName} learning.
${wordsContext}

Instructions:
1. Create a mix of question styles:
   - Contextual fill-in-the-blank sentences (e.g. "She was very ___ after running 10 miles. (charchagan)")
   - Translation and meaning identification
   - Real-life conversational usage
2. For each question:
   - "question": clear question prompt in ${fromName} or with context
   - "options": exactly 4 distinct options in ${toName} (1 correct, 3 realistic distractors)
   - "correctAnswer": the exact correct option string
   - "explanation": brief, friendly 1-sentence explanation why this answer is correct (in ${toName} or Uzbek)
   - "type": "multiple" or "input"

Return ONLY a valid JSON object matching this schema:
{
  "questions": [
    {
      "question": "string",
      "options": ["opt1", "opt2", "opt3", "opt4"],
      "correctAnswer": "string",
      "explanation": "string",
      "type": "multiple"
    }
  ]
}`;

  const result = await callGeminiApi(prompt, undefined, onProgress);

  const questions: AiQuizQuestion[] = (result?.questions || []).map(
    (q: any, idx: number) => ({
      id: `ai_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      question: String(q.question || ""),
      options: Array.isArray(q.options)
        ? q.options.map((o: any) => String(o).trim())
        : [q.correctAnswer],
      correctAnswer: String(q.correctAnswer || "").trim(),
      explanation: String(q.explanation || ""),
      type: q.type === "input" ? "input" : "multiple",
      isAiGenerated: true,
    })
  );

  return questions;
}

/**
 * 3. AI ANSWER EVALUATOR:
 * Intelligently checks user input (allowing synonyms, minor typos, or equivalent phrasing)
 */
export async function evaluateAnswerWithAi(
  question: string,
  expectedAnswer: string,
  userAnswer: string
): Promise<{ isCorrect: boolean; feedback: string }> {
  try {
    const prompt = `You are an encouraging language teacher.
Question: "${question}"
Expected correct answer: "${expectedAnswer}"
User's submitted answer: "${userAnswer}"

Determine if the user's answer is correct or acceptable (allow minor typos, synonyms, or grammatical variations).
Return JSON:
{
  "isCorrect": true/false,
  "feedback": "Short 1-sentence feedback in Uzbek explaining whether it is correct or what was expected."
}`;

    const res = await callGeminiApi(prompt);
    return {
      isCorrect: Boolean(res?.isCorrect),
      feedback: res?.feedback || (res?.isCorrect ? "To'g'ri!" : `To'g'ri javob: ${expectedAnswer}`),
    };
  } catch {
    const isCorrect =
      userAnswer.trim().toLowerCase() === expectedAnswer.trim().toLowerCase();
    return {
      isCorrect,
      feedback: isCorrect ? "To'g'ri!" : `To'g'ri javob: ${expectedAnswer}`,
    };
  }
}

export interface WordAiDetails {
  word: string;
  phonetic?: string;
  partOfSpeech?: string;
  definition: string;
  exampleSentence: string;
  exampleTranslation: string;
  synonyms: string[];
  mnemonics?: string;
}

/**
 * 4. AI WORD DETAILS & CONTEXT EXPLAINER:
 * Generates rich examples, pronunciation guide, and memory mnemonics for any word.
 */
export async function explainWordWithAi(
  word: string,
  mode: string = "uz-en"
): Promise<WordAiDetails> {
  const [, toLang] = mode.split("-");
  const langMap: Record<string, string> = {
    uz: "Uzbek",
    en: "English",
    ru: "Russian",
  };

  const toName = langMap[toLang] || "Uzbek";

  const prompt = `You are an expert bilingual lexicographer and language teacher.
Explain the word "${word}" thoroughly for someone learning with target language ${toName}.
Return ONLY valid JSON matching this schema:
{
  "word": "${word}",
  "phonetic": "[IPA transcription]",
  "partOfSpeech": "noun/verb/adjective/etc.",
  "definition": "Clear concise definition in ${toName}",
  "exampleSentence": "A natural, helpful example sentence using the word in English (or source language)",
  "exampleTranslation": "Accurate natural translation of that example sentence into ${toName}",
  "synonyms": ["synonym1", "synonym2", "synonym3"],
  "mnemonics": "A fun, memorable tip or association in ${toName} to easily remember this word"
}`;

  const res = await callGeminiApi(prompt);
  return {
    word,
    phonetic: res?.phonetic || undefined,
    partOfSpeech: res?.partOfSpeech || undefined,
    definition: res?.definition || "",
    exampleSentence: res?.exampleSentence || "",
    exampleTranslation: res?.exampleTranslation || "",
    synonyms: Array.isArray(res?.synonyms) ? res.synonyms : [],
    mnemonics: res?.mnemonics || undefined,
  };
}

export interface AiStoryResult {
  title: string;
  story: string;
  translation: string;
  wordsUsed: string[];
}

/**
 * 5. AI STORY GENERATOR:
 * Generates an entertaining, contextual story from selected words.
 */
export async function generateStoryWithAi(
  words: { word: string; translation?: string }[],
  targetLanguage: string = "English"
): Promise<AiStoryResult> {
  const wordsListStr = words
    .map((w) => `${w.word}${w.translation ? ` (${w.translation})` : ""}`)
    .join(", ");

  const prompt = `You are a creative storyteller and master language pedagogue.
Create a short, captivating, and easy-to-read story in ${targetLanguage} that naturally integrates ALL of the following vocabulary words:
${wordsListStr}

Rules:
1. The story should be 1-2 paragraphs (around 70-130 words), entertaining and context-rich.
2. In the story, mark each of the targeted vocabulary words with double asterisks like **word** so they can be highlighted.
3. Provide an accurate, natural translation of the entire story into Uzbek (O'zbek).
4. Return ONLY valid JSON matching this schema:
{
  "title": "Story Title in ${targetLanguage}",
  "story": "The full story in ${targetLanguage} with **target words** bolded...",
  "translation": "To'liq hikoyaning o'zbekcha tarjimasi...",
  "wordsUsed": ["word1", "word2"]
}`;

  const res = await callGeminiApi(prompt);
  return {
    title: res?.title || "Hikoya",
    story: res?.story || "",
    translation: res?.translation || "",
    wordsUsed: Array.isArray(res?.wordsUsed)
      ? res.wordsUsed
      : words.map((w) => w.word),
  };
}

export interface SentenceEvaluationResult {
  score: number; // 0 to 100
  isCorrect: boolean;
  correctedSentence: string;
  feedback: string;
  betterAlternatives: string[];
}

/**
 * 6. AI SENTENCE CHECKER & TUTOR:
 * Checks user-written sentences for grammar, word usage, and natural style.
 */
export async function evaluateUserSentenceWithAi(
  targetWord: string,
  userSentence: string,
  language: string = "English"
): Promise<SentenceEvaluationResult> {
  const prompt = `You are an encouraging and precise language tutor.
A student was tasked with writing a sentence in ${language} using the target word "${targetWord}".
The student wrote:
"${userSentence}"

Evaluate this sentence:
1. Did the student use "${targetWord}" properly with correct grammar, spelling, punctuation, and natural collocations?
2. Give a score from 0 to 100.
3. If there are any grammatical or spelling mistakes, provide the corrected sentence.
4. Give a warm, constructive explanation in Uzbek (O'zbek tilida tushuntiring).
5. Suggest 1 or 2 more natural or advanced alternative ways to say it.

Return ONLY valid JSON matching this schema:
{
  "score": 95,
  "isCorrect": true,
  "correctedSentence": "Corrected sentence",
  "feedback": "O'zbek tilida xatolar va maqtov izohi",
  "betterAlternatives": ["Alternative 1", "Alternative 2"]
}`;

  const res = await callGeminiApi(prompt);
  return {
    score: typeof res?.score === "number" ? res.score : 80,
    isCorrect: Boolean(res?.isCorrect),
    correctedSentence: res?.correctedSentence || userSentence,
    feedback: res?.feedback || "Yaxshi urinish!",
    betterAlternatives: Array.isArray(res?.betterAlternatives)
      ? res.betterAlternatives
      : [],
  };
}

export interface AiDiagnosticsResult {
  healthScore: number;
  summary: string;
  identifiedWeaknesses: string[];
  recommendations: string[];
  focusWords: { word: string; reason: string; priority: "high" | "medium" }[];
}

/**
 * 7. AI VOCABULARY DIAGNOSTICS & RETENTION AUDIT:
 * Analyzes struggling words, retention health, and generates a personalized study plan.
 */
export async function generateVocabularyDiagnosticsWithAi(
  words: Word[],
  targetLanguage: string = "English"
): Promise<AiDiagnosticsResult> {
  const today = new Date().toISOString().split("T")[0];

  const weakWords = words.filter(
    (w) =>
      (w.repetition || 0) === 0 ||
      (w.efactor || 2.5) < 2.2 ||
      (w.nextReviewDate && w.nextReviewDate <= today)
  );

  const sampleWeak = weakWords.slice(0, 15).map((w) => ({
    word: w.en || w.uz || w.ru,
    repetition: w.repetition || 0,
    efactor: w.efactor || 2.5,
    lastDueDate: w.nextReviewDate,
  }));

  const totalWords = words.length;
  const weakCount = weakWords.length;
  const masteredCount = words.filter((w) => (w.repetition || 0) >= 3).length;

  const prompt = `You are a personalized AI language learning tutor and diagnostic expert.
Analyze this student's vocabulary database:
- Total words in dictionary: ${totalWords}
- Struggling or due words needing practice: ${weakCount}
- Mastered words: ${masteredCount}
- Sample of struggling/due words: ${JSON.stringify(sampleWeak)}

Provide an insightful, motivating, and actionable diagnostic report in Uzbek (O'zbek tilida).
Calculate an overall retention health score from 10 to 100 based on mastery vs weak words.

Return ONLY valid JSON matching this schema:
{
  "healthScore": 78,
  "summary": "O'quvchining hozirgi holati va xotirada saqlanish darajasi haqida 2 jumlali xulosa",
  "identifiedWeaknesses": [
    "Zaif tomon 1",
    "Zaif tomon 2"
  ],
  "recommendations": [
    "Amaliy maslahat 1",
    "Amaliy maslahat 2"
  ],
  "focusWords": [
    {
      "word": "string",
      "reason": "Nima uchun ushbu so'zga e'tibor qaratish kerak",
      "priority": "high"
    }
  ]
}`;

  const res = await callGeminiApi(prompt);
  return {
    healthScore: typeof res?.healthScore === "number" ? res.healthScore : 75,
    summary: res?.summary || "Lug'atingiz holati tahlil qilindi.",
    identifiedWeaknesses: Array.isArray(res?.identifiedWeaknesses)
      ? res.identifiedWeaknesses
      : [],
    recommendations: Array.isArray(res?.recommendations)
      ? res.recommendations
      : [],
    focusWords: Array.isArray(res?.focusWords)
      ? res.focusWords
      : sampleWeak.slice(0, 5).map((w) => ({
          word: String(w.word || ""),
          reason: "Qayta takrorlash tavsiya etiladi",
          priority: "high" as const,
        })),
  };
}

export interface SpeakingMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  translation?: string;
  correction?: string;
}

/**
 * 8. AI SPEAKING COACH & CONVERSATION PARTNER:
 * Conversational companion that replies naturally and gently corrects grammar/word slips.
 */
export async function chatWithSpeakingCoach(
  topic: string,
  chatHistory: { role: "assistant" | "user"; text: string }[],
  userMessage: string,
  targetLanguage: string = "English"
): Promise<{ reply: string; translation: string; correction?: string }> {
  const prompt = `You are a warm, engaging, and patient speaking practice partner named "Vocan AI".
Topic of discussion: "${topic}"
Target language being practiced: "${targetLanguage}"

Recent conversation:
${JSON.stringify(chatHistory.slice(-6))}

The student just said:
"${userMessage}"

Instructions:
1. Check the student's statement for any grammatical, vocabulary, or pronunciation/spelling slips.
   - If there is an error, provide a gentle, polite 1-sentence tip or correction in Uzbek (O'zbek tilida).
   - If their sentence is correct, set "correction" to null.
2. Reply naturally to the student in ${targetLanguage} like a friendly native conversationalist.
   - Keep your response conversational and concise (1-2 sentences).
   - End with a natural follow-up question to keep the conversation flowing.
3. Provide an Uzbek translation of your reply.

Return ONLY valid JSON matching this schema:
{
  "reply": "Your conversational response in ${targetLanguage} with follow-up question...",
  "translation": "Sizning javobingizning o'zbekcha tarjimasi...",
  "correction": "Agar o'quvchi xato qilgan bo'lsa, o'zbekcha muloyim tushuntirish, aks holda null"
}`;

  const res = await callGeminiApi(prompt);
  return {
    reply: res?.reply || "That's interesting! Could you tell me more about that?",
    translation: res?.translation || "Bu juda qiziq! Bu haqida ko'proq aytib bera olasizmi?",
    correction: res?.correction || undefined,
  };
}


