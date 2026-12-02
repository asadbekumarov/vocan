import QuizOption from "@/components/QuizOption";
import { Palette, Shadows, UI, Typography } from "@/constants/theme";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { getWords, updateWord } from "@/storage/wordStorage";
import { calculateSRS } from "@/utils/srs";
import { Word } from "@/types/Word";
import { generateQuiz, QuizMode } from "@/utils/generateQuiz";
import { MotiView } from "@/utils/moti-wrapper";
import {
  isExpoGo,
  SpeechRecModule,
  useSpeechRecEventSafe,
} from "@/utils/speech-manager";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Platform,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { generateAiQuizQuestions, evaluateAnswerWithAi } from "@/services/geminiService";
import * as Speech from "expo-speech";
import Toast from "react-native-toast-message";

const QUIZ_MODES: { id: QuizMode; from: string; to: string; color: string }[] = [
  { id: "uz-en", from: "UZ", to: "EN", color: Palette.emerald500 },
  { id: "en-uz", from: "EN", to: "UZ", color: '#3B82F6' },
  { id: "uz-ru", from: "UZ", to: "RU", color: Palette.amber500 },
  { id: "ru-uz", from: "RU", to: "UZ", color: '#8B5CF6' },
  { id: "en-ru", from: "EN", to: "RU", color: '#EC4899' },
  { id: "ru-en", from: "RU", to: "EN", color: '#14B8A6' },
];

// Ovoz bilan javob berish funksiyasi (AI va Web Speech integratsiyasi bilan yoqildi)
const ENABLE_SPEECH_RECOGNITION = true;

export default function QuizScreen() {
  const { t } = useLanguage();
  const { theme, isDark } = useTheme();
  const [mode, setMode] = useState<QuizMode>("uz-en");
  const [words, setWords] = useState<Word[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const tabBarHeight = useBottomTabBarHeight();
  const bottomPad = Math.max(40, tabBarHeight);

  const [sessionQuestions, setSessionQuestions] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [userInput, setUserInput] = useState("");
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [totalTime, setTotalTime] = useState<number>(0);
  const [isListening, setIsListening] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiProgressText, setAiProgressText] = useState("");

  const timerRef = useRef<any>(null);
  const webRecognitionRef = useRef<any>(null);

  useSpeechRecEventSafe("start", () => {
    if (ENABLE_SPEECH_RECOGNITION) setIsListening(true);
  });
  useSpeechRecEventSafe("end", () => {
    if (ENABLE_SPEECH_RECOGNITION) setIsListening(false);
  });
  useSpeechRecEventSafe("result", (event: any) => {
    if (ENABLE_SPEECH_RECOGNITION && event.results && event.results.length > 0) {
      setUserInput(event.results[0]?.transcript);
    }
  });
  useSpeechRecEventSafe("error", (event: any) => {
    if (ENABLE_SPEECH_RECOGNITION) {
      console.log("Speech recognition error:", event.error, event.message);
      setIsListening(false);
    }
  });

  const speakQuestion = (text: string, langCode: string) => {
    const langMap: Record<string, string> = {
      en: "en-US",
      uz: "uz-UZ",
      ru: "ru-RU",
    };
    Speech.speak(text, {
      language: langMap[langCode] || "en-US",
      pitch: 1.0,
      rate: 0.9,
    });
  };

  const startListening = async () => {
    if (!ENABLE_SPEECH_RECOGNITION) return;

    setUserInput("");
    const [, to] = mode.split("-");
    const langMap: Record<string, string> = {
      en: "en-US",
      uz: "uz-UZ",
      ru: "ru-RU",
    };

    // Web Speech API support
    if (Platform.OS === "web") {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        Toast.show({
          type: "info",
          text1: "Ovozli rejim",
          text2: "Brauzeringiz Web Speech API ni qo'llab-quvvatlamaydi (Chrome/Edge tavsiya etiladi)",
        });
        return;
      }

      try {
        if (webRecognitionRef.current) {
          try { webRecognitionRef.current.abort(); } catch {}
        }
        const recognition = new SpeechRecognition();
        webRecognitionRef.current = recognition;
        recognition.lang = langMap[to] || "en-US";
        recognition.interimResults = true;
        recognition.continuous = false;

        recognition.onstart = () => setIsListening(true);
        recognition.onresult = (event: any) => {
          if (event.results && event.results.length > 0) {
            const transcript = event.results[0][0]?.transcript || "";
            setUserInput(transcript);
          }
        };
        recognition.onerror = (e: any) => {
          console.warn("Web speech error:", e);
          setIsListening(false);
        };
        recognition.onend = () => {
          setIsListening(false);
        };
        recognition.start();
        return;
      } catch (err) {
        console.error("Web speech recognition error:", err);
        setIsListening(false);
        return;
      }
    }

    // Native mobile support
    if (isExpoGo) {
      Toast.show({
        type: "error",
        text1: t("error") || "Xatolik",
        text2: t("speechNotSupported") || "Ovozli rejim Expo Go'da ishlamaydi (Development Build kerak)",
      });
      return;
    }

    try {
      const permissions = await SpeechRecModule?.requestPermissionsAsync();
      if (!permissions?.granted) {
        console.warn("Speech recognition permissions not granted");
        return;
      }

      await SpeechRecModule?.start({
        lang: langMap[to] || "en-US",
        interimResults: true,
      });
    } catch (e) {
      console.error("Error starting speech recognition:", e);
    }
  };

  const stopListening = async () => {
    if (!ENABLE_SPEECH_RECOGNITION) return;
    if (Platform.OS === "web" && webRecognitionRef.current) {
      try {
        webRecognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }
    try {
      await SpeechRecModule?.stop();
    } catch (e) {
      console.error("Error stopping speech recognition:", e);
    }
  };

  const handleConfirm = async () => {
    if (isConfirmed) return;
    const currentQuiz = sessionQuestions[currentIndex];
    const isInputType =
      currentQuiz.type === "input" ||
      (ENABLE_SPEECH_RECOGNITION && currentQuiz.type === "speech");

    if (!isInputType && !selectedOption) return;
    if (isInputType && !userInput.trim()) return;

    if (ENABLE_SPEECH_RECOGNITION && isListening) {
      stopListening();
    }

    let isCorrect = false;
    let aiEvaluationFeedback = "";

    if (isInputType) {
      const cleanUser = userInput.trim().toLowerCase();
      const cleanExpected = currentQuiz.correctAnswer.trim().toLowerCase();

      if (cleanUser === cleanExpected) {
        isCorrect = true;
      } else {
        // Evaluate with Gemini AI
        try {
          const evalResult = await evaluateAnswerWithAi(
            currentQuiz.question,
            currentQuiz.correctAnswer,
            userInput
          );
          isCorrect = evalResult.isCorrect;
          aiEvaluationFeedback = evalResult.feedback;
        } catch {
          isCorrect = false;
        }
      }
    } else {
      isCorrect = selectedOption === currentQuiz.correctAnswer;
    }

    if (currentQuiz.word) {
      const quality = isCorrect ? (isInputType ? 4 : 5) : 0; 
      const updatedSrsFields = calculateSRS(currentQuiz.word, quality);
      const updatedWord = { ...currentQuiz.word, ...updatedSrsFields };
      updateWord(updatedWord).catch(console.error);
    }

    if (isCorrect) {
      setScore((s) => s + 1);
      Toast.show({
        type: "success",
        text1: t("correct") || "To'g'ri!",
        text2: aiEvaluationFeedback || (t("greatJob") || "Ajoyib ish!"),
      });
    } else {
      Toast.show({
        type: "error",
        text1: t("incorrect") || "Noto'g'ri",
        text2: aiEvaluationFeedback || `${t("correctIs")} ${currentQuiz.correctAnswer}`,
      });
    }
    setIsConfirmed(true);

    // Speak the answer aloud for audio reinforcement
    try {
      const [, targetTo] = mode.split("-");
      const langMap: Record<string, string> = {
        en: "en-US",
        uz: "uz-UZ",
        ru: "ru-RU",
      };
      Speech.speak(currentQuiz.correctAnswer, {
        language: langMap[targetTo] || "en-US",
        pitch: 1.0,
        rate: 0.9,
      });
    } catch (e) {
      console.warn("Speech playback error:", e);
    }

    // Auto-advance after 2.5 seconds to give user time to see result and explanation
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      handleNext();
    }, 2500);
  };

  const startQuiz = useCallback((allWords: Word[], currentMode: QuizMode) => {
    const modeParts = currentMode.split("-") as [keyof Word, keyof Word];
    const to = modeParts[1];
    const modeWords = (allWords || []).filter((w) => !!w[modeParts[0]] && !!w[to]);

    if (modeWords.length >= 4) {
      const today = new Date().toISOString().split("T")[0];
      const dueWords = modeWords
        .filter((w) => !w.nextReviewDate || w.nextReviewDate <= today)
        .sort(() => Math.random() - 0.5);
      const nonDueWords = modeWords
        .filter((w) => w.nextReviewDate && w.nextReviewDate > today)
        .sort(() => Math.random() - 0.5);

      const shuffledQuestions = [...dueWords, ...nonDueWords];
      
      const allowedTypes = ["multiple", "input", "speech"];

      const questions = shuffledQuestions.map((w) =>
        generateQuiz(modeWords, currentMode, w, allowedTypes),
      );

      setSessionQuestions(questions);
      setCurrentIndex(0);
      setScore(0);
      setSelectedOption(null);
      setUserInput("");
      setIsConfirmed(false);
      setIsFinished(false);
      setStartTime(Date.now());
      setTotalTime(0);
    } else {
      setSessionQuestions([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const load = async () => {
        setIsLoading(true);
        const data = await getWords();
        setWords(data);
        startQuiz(data, mode);
        setIsLoading(false);
      };
      load();
    }, [mode, startQuiz]),
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const changeMode = (newMode: QuizMode) => {
    setMode(newMode);
    startQuiz(words, newMode);
  };

  const handleGenerateAiQuiz = async () => {
    try {
      setIsGeneratingAi(true);
      setAiProgressText("Gemini AI savollar yaratmoqda...");
      const aiQuestions = await generateAiQuizQuestions(words, mode, 5, (msg) => {
        setAiProgressText(msg);
      });

      if (aiQuestions && aiQuestions.length > 0) {
        setSessionQuestions(aiQuestions);
        setCurrentIndex(0);
        setScore(0);
        setSelectedOption(null);
        setUserInput("");
        setIsConfirmed(false);
        setIsFinished(false);
        setStartTime(Date.now());
        setTotalTime(0);
        Toast.show({
          type: "success",
          text1: "AI Savollar tayyor!",
          text2: "5 ta yangi interaktiv test savoli tuzildi",
        });
      } else {
        Toast.show({
          type: "error",
          text1: "Xatolik",
          text2: "AI savol yarata olmadi",
        });
      }
    } catch (err: any) {
      console.error("AI Quiz error:", err);
      Toast.show({
        type: "error",
        text1: "AI xatolik",
        text2: err?.message || "Savollar yaratishda xatolik yuz berdi",
      });
    } finally {
      setIsGeneratingAi(false);
      setAiProgressText("");
    }
  };

  const handleSelect = (option: string) => {
    if (!isConfirmed) {
      setSelectedOption(option);
    }
  };

  const handleNext = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (currentIndex < sessionQuestions.length - 1) {
      setCurrentIndex((i) => i + 1);
      setSelectedOption(null);
      setUserInput("");
      setIsConfirmed(false);
    } else {
      setTotalTime(Math.round((Date.now() - startTime) / 1000));
      setIsFinished(true);
    }
  }, [currentIndex, sessionQuestions.length, startTime]);

  // ── RESULTS SCREEN ──
  if (isFinished) {
    const percentage = Math.round((score / sessionQuestions.length) * 100);
    const isGood = percentage >= 70;
    
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: Platform.OS === "web" ? 120 : 40,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.contentWrapper}>
            <MotiView
              from={{ opacity: 0, translateY: -15 }}
              animate={{ opacity: 1, translateY: 0 }}
              transition={{ type: "timing", duration: 250 }}
              style={styles.header}
            >
              <Text style={[styles.title, { color: theme.text }]}>
                {t("results")}
              </Text>
            </MotiView>
            <MotiView
              from={{ opacity: 0, translateY: 50, scale: 0.9 }}
              animate={{ opacity: 1, translateY: 0, scale: 1 }}
              transition={{ type: "timing", duration: 250, delay: 100 }}
              style={[
                styles.resultsCard,
                { backgroundColor: theme.card },
                isDark ? Shadows.dark.md : Shadows.light.md,
              ]}
            >
              {/* Result Icon */}
              <MotiView
                from={{ scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", delay: 200 }}
              >
                <View style={[styles.resultIconBox, { 
                  backgroundColor: isGood 
                    ? (isDark ? 'rgba(16,185,129,0.15)' : Palette.emerald50) 
                    : (isDark ? 'rgba(244,63,94,0.15)' : Palette.rose50) 
                }]}>
                  <Ionicons 
                    name={isGood ? "trophy" : "refresh"} 
                    size={44} 
                    color={isGood ? Palette.emerald500 : Palette.rose500} 
                  />
                </View>
              </MotiView>

              <Text style={[styles.scoreTitle, { color: theme.text }]}>
                {t("quizComplete")}
              </Text>
              
              {/* Stats Row */}
              <View style={styles.statsContainer}>
                <View style={[styles.statBox, { backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : Palette.emerald50 }]}>
                  <Text style={[styles.statValue, { color: Palette.emerald500 }]}>{score}</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t("correctCount")}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: isDark ? 'rgba(244,63,94,0.1)' : Palette.rose50 }]}>
                  <Text style={[styles.statValue, { color: Palette.rose500 }]}>
                    {sessionQuestions.length - score}
                  </Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t("incorrectCount")}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: isDark ? 'rgba(99,102,241,0.1)' : Palette.indigo50 }]}>
                  <Text style={[styles.statValue, { color: theme.tint }]}>{totalTime}s</Text>
                  <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t("seconds")}</Text>
                </View>
              </View>

              {/* Progress Bar */}
              <View style={[styles.percentageBar, { backgroundColor: theme.surfaceSubtle }]}>
                <MotiView
                  from={{ width: "0%" }}
                  animate={{ width: `${percentage}%` }}
                  transition={{ type: "timing", duration: 500, delay: 300 }}
                  style={[styles.percentageFill, { 
                    backgroundColor: isGood ? Palette.emerald500 : Palette.amber500 
                  }]}
                />
              </View>
              <Text style={[styles.percentageText, { color: isGood ? Palette.emerald500 : Palette.amber500 }]}>
                {percentage}% {t("accuracy")}
              </Text>

              {/* Restart */}
              <TouchableOpacity
                style={[styles.restartButton, { backgroundColor: theme.tint }]}
                onPress={() => startQuiz(words, mode)}
                activeOpacity={0.8}
              >
                <Ionicons name="refresh" size={20} color="#fff" style={{ marginRight: 8 }} />
                <Text style={styles.restartButtonText}>{t("tryAgain")}</Text>
              </TouchableOpacity>
            </MotiView>
          </View>
        </ScrollView>
      </View>
    );
  }

  const currentQuiz = sessionQuestions[currentIndex];

  const [currentFrom, currentTo] = mode.split("-");
  const langNames: Record<string, string> = {
    uz: t("uzbek") || "o'zbek",
    en: t("english") || "ingliz",
    ru: t("russian") || "rus",
  };
  const targetLang = langNames[currentTo] || "";

  const progressPercent = sessionQuestions.length > 0 ? ((currentIndex) / sessionQuestions.length) * 100 : 0;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.contentWrapper}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: Platform.OS === "web" ? 120 : 40,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTop}>
              <Text style={[styles.title, { color: theme.text }]}>
                {t("quiz")}
              </Text>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <TouchableOpacity
                  style={[
                    styles.aiHeaderBtn,
                    {
                      backgroundColor: isDark ? "rgba(99,102,241,0.18)" : Palette.indigo50,
                      borderColor: theme.tint,
                    },
                  ]}
                  onPress={handleGenerateAiQuiz}
                  disabled={isGeneratingAi}
                  activeOpacity={0.8}
                >
                  {isGeneratingAi ? (
                    <ActivityIndicator size="small" color={theme.tint} />
                  ) : (
                    <Ionicons name="sparkles" size={15} color={theme.tint} />
                  )}
                  <Text style={[styles.aiHeaderBtnText, { color: theme.tint }]}>
                    {isGeneratingAi ? "Tuzilmoqda..." : "AI Savollar"}
                  </Text>
                </TouchableOpacity>

                {sessionQuestions.length > 0 && (
                  <View
                    style={[
                      styles.progressBadge,
                      {
                        backgroundColor: isDark ? 'rgba(99,102,241,0.12)' : Palette.indigo50,
                      },
                    ]}
                  >
                    <Text style={[styles.progressText, { color: theme.tint }]}>
                      {currentIndex + 1} / {sessionQuestions.length}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Progress bar */}
            {sessionQuestions.length > 0 && (
              <View style={[styles.quizProgressBar, { backgroundColor: theme.surfaceSubtle }]}>
                <MotiView
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ type: "timing", duration: 300 }}
                  style={[styles.quizProgressFill, { backgroundColor: theme.tint }]}
                />
              </View>
            )}
          </View>

          {/* Mode Selector */}
          <View style={styles.modeSelector}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.modeScroll}
            >
              {QUIZ_MODES.map((m) => {
                const isActive = mode === m.id;
                const [mFrom, mTo] = m.id.split("-");
                const isMirror = mFrom === currentTo && mTo === currentFrom;
                const isMainPair = isActive || isMirror;

                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[
                      styles.modeItem,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      },
                      isActive && {
                        backgroundColor: theme.tint,
                        borderColor: theme.tint,
                      },
                      isMirror && { borderColor: theme.tint },
                      !isMainPair && styles.modeItemDimmed,
                    ]}
                    onPress={() => changeMode(m.id)}
                  >
                    <View style={styles.modeLabelContainer}>
                      <Text
                        style={[
                          styles.modeLabel,
                          { color: theme.text },
                          isActive && styles.modeLabelActive,
                          isMirror && { color: theme.tint },
                        ]}
                      >
                        {m.from}
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={10}
                        color={isActive ? "#fff" : theme.tint}
                      />
                      <Text
                        style={[
                          styles.modeLabel,
                          { color: theme.text },
                          isActive && styles.modeLabelActive,
                          isMirror && { color: theme.tint },
                        ]}
                      >
                        {m.to}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {isLoading ? (
            <View style={styles.centered}>
              <Text
                style={[styles.errorText, { color: theme.textSecondary }]}
              >
                {t("loading")}
              </Text>
            </View>
          ) : currentQuiz ? (
            <View style={[styles.quizArea, { paddingBottom: bottomPad }]}>
                {/* Question Card */}
                <MotiView
                  key={currentIndex}
                  from={{ opacity: 0, scale: 0.95, translateY: -8 }}
                  animate={{ opacity: 1, scale: 1, translateY: 0 }}
                  transition={{ type: "timing", duration: 250 }}
                  style={[
                    styles.questionCard,
                    { backgroundColor: theme.card },
                    isDark ? Shadows.dark.md : Shadows.light.md,
                  ]}
                >
                  <View style={styles.questionCardHeader}>
                    <View style={[styles.questionTypeBadge, { backgroundColor: isDark ? 'rgba(99,102,241,0.12)' : Palette.indigo50 }]}>
                      <Ionicons 
                        name={currentQuiz.type === 'input' ? 'create' : currentQuiz.type === 'speech' ? 'mic' : 'list'} 
                        size={12} 
                        color={theme.tint} 
                      />
                      <Text style={[styles.questionTypeBadgeText, { color: theme.tint }]}>
                        {currentQuiz.type === 'input' ? (t("quizTypeWrite") || 'Yozing') : currentQuiz.type === 'speech' ? (t("quizTypeSpeak") || 'Ayting') : (t("quizTypeSelect") || 'Tanlang')}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.speakQuestionBtn,
                        { backgroundColor: isDark ? "rgba(99,102,241,0.15)" : Palette.indigo50 },
                      ]}
                      onPress={() => speakQuestion(currentQuiz.question, currentFrom)}
                      hitSlop={UI.hitSlop}
                    >
                      <Ionicons name="volume-medium" size={16} color={theme.tint} />
                    </TouchableOpacity>
                  </View>

                  <Text style={[styles.questionText, { color: theme.text }]}>
                    {currentQuiz.question}
                  </Text>
                </MotiView>
              
              {/* Answer Area */}
              {currentQuiz.type === "input" ? (
                <MotiView
                  from={{ opacity: 0, translateY: 10 }}
                  animate={{ opacity: 1, translateY: 0 }}
                  style={[
                    styles.inputContainer,
                    {
                      backgroundColor: theme.inputBackground,
                      borderColor: isConfirmed
                        ? userInput.trim().toLowerCase() === currentQuiz.correctAnswer.trim().toLowerCase()
                          ? Palette.emerald500
                          : Palette.rose500
                        : theme.inputBorder,
                    },
                  ]}
                >
                  <View style={styles.inputWithMicRow}>
                    <TextInput
                      style={[styles.answerInput, { flex: 1, color: theme.text }]}
                      placeholder={`${targetLang} ${t("writeInTargetLang") || "tilida yozing..."}`}
                      placeholderTextColor={theme.muted}
                      value={userInput}
                      onChangeText={setUserInput}
                      editable={!isConfirmed}
                      autoFocus
                      onSubmitEditing={handleConfirm}
                    />
                    <TouchableOpacity
                      style={[
                        styles.inputMicBtn,
                        {
                          backgroundColor: isListening
                            ? Palette.rose500
                            : isDark
                            ? "rgba(99,102,241,0.15)"
                            : Palette.indigo50,
                        },
                      ]}
                      onPress={isListening ? stopListening : startListening}
                      disabled={isConfirmed}
                      hitSlop={UI.hitSlop}
                    >
                      <Ionicons
                        name={isListening ? "mic" : "mic-outline"}
                        size={18}
                        color={isListening ? "#fff" : theme.tint}
                      />
                    </TouchableOpacity>
                  </View>
                </MotiView>
              ) : ENABLE_SPEECH_RECOGNITION && currentQuiz.type === "speech" ? (
                <View style={styles.voiceArea}>
                  <MotiView
                    animate={{
                      scale: isListening ? [1, 1.2, 1] : 1,
                      opacity: isListening ? [0.8, 1, 0.8] : 1,
                    }}
                    transition={{
                      loop: Infinity,
                      duration: 1000,
                    }}
                  >
                    <TouchableOpacity
                      style={[
                        styles.micButton,
                        {
                          backgroundColor: isListening ? Palette.rose500 : theme.tint,
                          borderColor: isConfirmed
                            ? userInput.trim().toLowerCase() === currentQuiz.correctAnswer.trim().toLowerCase()
                              ? Palette.emerald500
                              : Palette.rose500
                            : "transparent",
                          borderWidth: isConfirmed ? 4 : 0,
                        },
                      ]}
                      onPress={isListening ? stopListening : startListening}
                      disabled={isConfirmed}
                    >
                      <Ionicons
                        name={isListening ? "stop" : "mic"}
                        size={36}
                        color="#fff"
                      />
                    </TouchableOpacity>
                  </MotiView>
                  <Text style={[styles.voiceText, { color: theme.text }]}>
                    {isExpoGo
                      ? t("speechNotSupported")
                      : isListening
                      ? t("listening")
                      : userInput
                      ? userInput
                      : t("pressToSpeak")}
                  </Text>
                </View>
              ) : (
                <View style={styles.optionsContainer}>
                  {currentQuiz.options.map((opt: string, idx: number) => (
                    <QuizOption
                      key={opt}
                      index={idx}
                      text={opt}
                      isSelected={selectedOption === opt}
                      isCorrect={isConfirmed && opt === currentQuiz.correctAnswer}
                      isWrong={
                        isConfirmed &&
                        selectedOption === opt &&
                        opt !== currentQuiz.correctAnswer
                      }
                      disabled={isConfirmed}
                      onPress={() => handleSelect(opt)}
                    />
                  ))}
                </View>
              )}

              {/* AI Explanation Box */}
              {isConfirmed && currentQuiz?.explanation ? (
                <MotiView
                  from={{ opacity: 0, translateY: 8 }}
                  animate={{ opacity: 1, translateY: 0 }}
                  style={[
                    styles.explanationBox,
                    {
                      backgroundColor: isDark ? "rgba(99,102,241,0.12)" : Palette.indigo50,
                      borderColor: isDark ? "rgba(99,102,241,0.3)" : Palette.indigo100,
                    },
                  ]}
                >
                  <View style={styles.explanationHeader}>
                    <Ionicons name="sparkles" size={16} color={theme.tint} />
                    <Text style={[styles.explanationTitle, { color: theme.tint }]}>
                      AI Tushuntirish
                    </Text>
                  </View>
                  <Text style={[styles.explanationText, { color: theme.text }]}>
                    {currentQuiz.explanation}
                  </Text>
                </MotiView>
              ) : null}

              {/* Confirm Button */}
              <View style={styles.footer}>
                {(selectedOption || ((currentQuiz.type === "input" || (ENABLE_SPEECH_RECOGNITION && currentQuiz.type === "speech")) && userInput.trim())) && !isConfirmed && (
                  <MotiView
                    from={{ opacity: 0, translateY: 10 }}
                    animate={{ opacity: 1, translateY: 0 }}
                    transition={{ type: "timing", duration: 200 }}
                  >
                    <TouchableOpacity
                      style={[
                        styles.mainButton,
                        { backgroundColor: theme.tint },
                      ]}
                      onPress={handleConfirm}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="checkmark" size={20} color="#fff" style={{ marginRight: 8 }} />
                      <Text style={styles.mainButtonText}>{t("confirm")}</Text>
                    </TouchableOpacity>
                  </MotiView>
                )}
              </View>
            </View>
          ) : (
          <View style={[styles.centered, { padding: 24 }]}>
            <View style={[styles.emptyQuizIcon, { backgroundColor: isDark ? 'rgba(99,102,241,0.1)' : Palette.indigo50 }]}>
              <Ionicons name="sparkles" size={44} color={theme.tint} />
            </View>
            <Text style={[styles.emptyQuizTitle, { color: theme.text }]}>
              Gemini AI Savollar Generatori
            </Text>
            <Text style={[styles.errorText, { color: theme.textSecondary, marginBottom: 20, maxWidth: 320 }]}>
              {mode.toUpperCase()}{" bo'yicha sun'iy intellekt orqali yangi, kontekstual test savollarini yarating."}
            </Text>
            <TouchableOpacity
              style={[styles.aiGenerateLargeBtn, { backgroundColor: theme.tint }]}
              onPress={handleGenerateAiQuiz}
              disabled={isGeneratingAi}
              activeOpacity={0.85}
            >
              {isGeneratingAi ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="sparkles" size={20} color="#fff" />
              )}
              <Text style={styles.aiGenerateLargeBtnText}>
                {isGeneratingAi ? (aiProgressText || "Savollar tuzilmoqda...") : "AI Savollar yaratish"}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
  },
  contentWrapper: {
    width: "100%",
    maxWidth: UI.maxContentWidth,
    paddingHorizontal: UI.padding,
    paddingTop: 60,
    flex: 1,
  },
  header: { marginBottom: UI.spacing.md },
  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { ...Typography.displaySmall },
  progressBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: UI.borderRadius.pill,
  },
  progressText: { ...Typography.labelMedium },
  quizProgressBar: {
    height: 4,
    borderRadius: 2,
    marginTop: 14,
    overflow: 'hidden',
  },
  quizProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  modeSelector: { marginBottom: UI.spacing.lg, marginHorizontal: -UI.padding },
  modeScroll: {
    paddingHorizontal: UI.padding,
  },
  modeItem: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: UI.borderRadius.pill,
    borderWidth: 1,
    marginRight: UI.spacing.sm,
  },
  modeItemDimmed: { opacity: 0.35 },
  modeLabel: {
    ...Typography.labelSmall,
    marginHorizontal: 3,
  },
  modeLabelActive: { color: "#fff" },
  modeLabelContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  quizArea: { flex: 1 },
  questionCard: {
    padding: 32,
    paddingTop: 20,
    borderRadius: UI.borderRadius.xl,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: UI.spacing.lg,
  },
  questionCardHeader: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  speakQuestionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  questionTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: UI.borderRadius.pill,
  },
  questionTypeBadgeText: {
    ...Typography.caption,
    fontWeight: '700',
  },
  questionText: { ...Typography.headingLarge, textAlign: "center" },
  optionsContainer: { gap: 0 },
  inputContainer: {
    padding: 12,
    paddingHorizontal: 14,
    borderRadius: UI.borderRadius.large,
    borderWidth: 2,
    marginTop: UI.spacing.md,
  },
  inputWithMicRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  inputMicBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  answerInput: {
    ...Typography.headingSmall,
    paddingVertical: 8,
    textAlign: "center",
  },
  voiceArea: {
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    gap: 20,
  },
  micButton: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceText: {
    ...Typography.headingSmall,
    textAlign: "center",
  },
  footer: { marginTop: UI.spacing.lg, marginBottom: 20 },
  mainButton: {
    paddingVertical: 16,
    borderRadius: UI.borderRadius.medium,
    alignItems: "center",
    justifyContent: 'center',
    flexDirection: 'row',
  },
  mainButtonText: { color: "#fff", ...Typography.labelLarge, fontWeight: '700' },
  resultsCard: {
    padding: UI.spacing.lg,
    borderRadius: UI.borderRadius.xl,
    alignItems: "center",
    marginTop: UI.spacing.lg,
  },
  resultIconBox: {
    width: 88,
    height: 88,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  statsContainer: {
    flexDirection: "row",
    justifyContent: "center",
    width: "100%",
    marginTop: UI.spacing.lg,
    gap: 12,
  },
  statBox: {
    alignItems: "center",
    flex: 1,
    paddingVertical: 16,
    borderRadius: UI.borderRadius.large,
  },
  statValue: {
    ...Typography.headingLarge,
  },
  statLabel: {
    ...Typography.caption,
    marginTop: 4,
    textTransform: "uppercase",
  },
  scoreTitle: { ...Typography.headingLarge, marginTop: UI.spacing.md },
  percentageBar: {
    height: 8,
    width: "100%",
    borderRadius: 4,
    marginTop: UI.spacing.lg,
    overflow: "hidden",
  },
  percentageFill: { height: "100%", borderRadius: 4 },
  percentageText: { ...Typography.headingMedium, marginTop: UI.spacing.sm },
  restartButton: {
    width: "100%",
    paddingVertical: 16,
    borderRadius: UI.borderRadius.medium,
    alignItems: "center",
    justifyContent: 'center',
    flexDirection: 'row',
    marginTop: UI.spacing.xl,
  },
  restartButtonText: { color: "#fff", ...Typography.labelLarge, fontWeight: '700' },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyQuizIcon: {
    width: 96,
    height: 96,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyQuizTitle: {
    ...Typography.headingMedium,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "center",
  },
  aiHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: UI.borderRadius.pill,
    borderWidth: 1,
  },
  aiHeaderBtnText: {
    ...Typography.labelSmall,
    fontWeight: "700",
  },
  explanationBox: {
    padding: 14,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
    marginTop: 14,
    gap: 6,
  },
  explanationHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  explanationTitle: {
    ...Typography.labelSmall,
    fontWeight: "800",
  },
  explanationText: {
    ...Typography.bodySmall,
    lineHeight: 18,
  },
  aiGenerateLargeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: UI.borderRadius.pill,
  },
  aiGenerateLargeBtnText: {
    color: "#fff",
    ...Typography.labelLarge,
    fontWeight: "700",
  },
  errorText: { ...Typography.bodyMedium, textAlign: "center" },
});
