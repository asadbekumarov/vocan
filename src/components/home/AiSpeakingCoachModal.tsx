import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Speech from "expo-speech";
import { Palette, UI, Typography, Shadows } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { MotiView } from "@/utils/moti-wrapper";
import {
  chatWithSpeakingCoach,
  SpeakingMessage,
} from "@/services/geminiService";
import {
  SpeechRecModule,
  useSpeechRecEventSafe,
} from "@/utils/speech-manager";
import Toast from "react-native-toast-message";

interface AiSpeakingCoachModalProps {
  visible: boolean;
  onClose: () => void;
}

const TOPICS = [
  { id: "travel", icon: "airplane", label: "Aeroport va Sayohat", prompt: "At an international airport check-in counter and passport control" },
  { id: "cafe", icon: "cafe", label: "Qahvaxona va Restoran", prompt: "Ordering food and drinks at a cozy coffee shop" },
  { id: "interview", icon: "briefcase", label: "Ish suhbati (Job Interview)", prompt: "A job interview for an IT / modern company role" },
  { id: "casual", icon: "chatbubbles", label: "Do'stona erkin suhbat", prompt: "Meeting a new friend and talking about hobbies, weekends, and life" },
  { id: "shopping", icon: "cart", label: "Do'konda xarid", prompt: "Shopping for clothes and asking for sizes, discounts, and prices" },
];

export default function AiSpeakingCoachModal({
  visible,
  onClose,
}: AiSpeakingCoachModalProps) {
  const { theme, isDark } = useTheme();

  const [selectedTopic, setSelectedTopic] = useState(TOPICS[0]);
  const [messages, setMessages] = useState<SpeakingMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);

  const scrollRef = useRef<ScrollView>(null);
  const webRecognitionRef = useRef<any>(null);
  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;

  const speakMessage = useCallback((text: string) => {
    Speech.speak(text, {
      language: "en-US",
      pitch: 1.0,
      rate: 0.88,
    });
  }, []);

  const stopListening = useCallback(async () => {
    if (Platform.OS === "web" && webRecognitionRef.current) {
      try {
        webRecognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }
    try {
      await SpeechRecModule?.stop();
    } catch {}
    setIsListening(false);
  }, []);

  const startNewTopic = useCallback((topic: typeof TOPICS[0]) => {
    Speech.stop();
    setMessages([]);
    setIsSending(true);

    const initialGreeting =
      topic.id === "travel"
        ? "Hello! Welcome to International Airport. May I see your passport and ticket, please?"
        : topic.id === "cafe"
        ? "Hi there! Welcome to our cafe. What can I get started for you today?"
        : topic.id === "interview"
        ? "Welcome! Thank you for coming today. Could you start by introducing yourself briefly?"
        : topic.id === "shopping"
        ? "Hello! Looking for anything specific today, or just browsing?"
        : "Hey there! Great to meet you. How has your week been so far?";

    const initialTranslation =
      topic.id === "travel"
        ? "Salom! Xalqaro aeroportga xush kelibsiz. Pasport va chiptangizni ko'rsata olasizmi?"
        : topic.id === "cafe"
        ? "Assalomu alaykum! Qahvaxonamizga xush kelibsiz. Bugun sizga nima taqdim etaylik?"
        : topic.id === "interview"
        ? "Xush kelibsiz! Bugun kelganingiz uchun rahmat. O'zingizni qisqacha tanishtirishdan boshlasangiz?"
        : topic.id === "shopping"
        ? "Salom! Biror aniq narsa qidiryapsizmi yoki shunchaki ko'zdan kechiryapsizmi?"
        : "Salom! Siz bilan tanishganimdan xursandman. Haftangiz qanday o'tmoqda?";

    const firstMsg: SpeakingMessage = {
      id: "1",
      role: "assistant",
      text: initialGreeting,
      translation: initialTranslation,
    };

    setMessages([firstMsg]);
    setIsSending(false);

    if (autoSpeakRef.current) {
      speakMessage(initialGreeting);
    }
  }, [speakMessage]);

  // Initialize conversation when modal opens or topic changes
  useEffect(() => {
    if (visible) {
      startNewTopic(selectedTopic);
    } else {
      Speech.stop();
      stopListening();
    }
  }, [visible, selectedTopic, startNewTopic, stopListening]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isSending) return;

    setInputText("");
    const userMsg: SpeakingMessage = {
      id: Date.now().toString(),
      role: "user",
      text,
    };

    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setIsSending(true);

    try {
      const chatHistory = newHistory.map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await chatWithSpeakingCoach(
        selectedTopic.prompt,
        chatHistory,
        text,
        "English"
      );

      const aiMsg: SpeakingMessage = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        text: res.reply,
        translation: res.translation,
        correction: res.correction,
      };

      setMessages((prev) => [...prev, aiMsg]);

      if (autoSpeak) {
        speakMessage(res.reply);
      }
    } catch {
      Toast.show({
        type: "error",
        text1: "AI Javob bermadi",
        text2: "Xabarni qayta yuborib ko'ring",
      });
    } finally {
      setIsSending(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  };

  useSpeechRecEventSafe("end", () => {
    if (visible) setIsListening(false);
  });
  useSpeechRecEventSafe("error", () => {
    if (visible) setIsListening(false);
  });
  useSpeechRecEventSafe("result", (event: any) => {
    if (visible && event.results && event.results.length > 0) {
      const transcript = event.results[0]?.transcript || "";
      if (transcript.trim()) {
        handleSend(transcript);
      }
    }
  });

  // Speech Recognition (Web & Native)
  const startListening = async () => {
    Speech.stop();
    if (Platform.OS === "web") {
      const SpeechRecognition =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        Toast.show({
          type: "info",
          text1: "Ovozli kiritish",
          text2: "Brauzeringizda Chrome yoki Edge tavsiya qilinadi",
        });
        return;
      }

      try {
        if (webRecognitionRef.current) {
          try {
            webRecognitionRef.current.abort();
          } catch {}
        }
        const recognition = new SpeechRecognition();
        webRecognitionRef.current = recognition;
        recognition.lang = "en-US";
        recognition.interimResults = false;
        recognition.continuous = false;

        recognition.onstart = () => setIsListening(true);
        recognition.onresult = (event: any) => {
          if (event.results && event.results.length > 0) {
            const transcript = event.results[0][0]?.transcript || "";
            if (transcript.trim()) {
              handleSend(transcript);
            }
          }
        };
        recognition.onerror = () => setIsListening(false);
        recognition.onend = () => setIsListening(false);
        recognition.start();
        return;
      } catch {
        setIsListening(false);
      }
    }

    if (!SpeechRecModule) {
      Toast.show({
        type: "info",
        text1: "Ovozli kiritish",
        text2: "Expo Go da ovozli kiritish qo'llab-quvvatlanmaydi",
      });
      return;
    }

    try {
      const permissions = await SpeechRecModule.requestPermissionsAsync();
      if (!permissions?.granted) return;

      setIsListening(true);
      await SpeechRecModule.start({
        lang: "en-US",
        interimResults: false,
      });
    } catch {
      setIsListening(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.card,
              borderColor: theme.border,
            },
            isDark ? Shadows.dark.lg : Shadows.light.lg,
          ]}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View
                style={[
                  styles.iconBadge,
                  {
                    backgroundColor: isDark
                      ? "rgba(16,185,129,0.15)"
                      : Palette.emerald50,
                  },
                ]}
              >
                <Ionicons name="mic" size={20} color={Palette.emerald500} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={[styles.title, { color: theme.text }]}>
                    AI Speaking Coach
                  </Text>
                  <View style={styles.liveBadge}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveText}>Jonli</Text>
                  </View>
                </View>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  {"Ingliz tilida og'zaki suhbat trenajyori"}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <TouchableOpacity
                onPress={() => setAutoSpeak(!autoSpeak)}
                style={[
                  styles.headerToolBtn,
                  {
                    backgroundColor: autoSpeak
                      ? isDark
                        ? "rgba(99,102,241,0.2)"
                        : Palette.indigo50
                      : theme.surfaceSubtle,
                  },
                ]}
                hitSlop={UI.hitSlop}
              >
                <Ionicons
                  name={autoSpeak ? "volume-high" : "volume-mute"}
                  size={18}
                  color={autoSpeak ? theme.tint : theme.textSecondary}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Topic Selector Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.topicScroll}
            contentContainerStyle={styles.topicScrollContent}
          >
            {TOPICS.map((topic) => {
              const isSelected = selectedTopic.id === topic.id;
              return (
                <TouchableOpacity
                  key={topic.id}
                  style={[
                    styles.topicChip,
                    {
                      backgroundColor: isSelected
                        ? theme.tint
                        : isDark
                        ? "rgba(255,255,255,0.06)"
                        : "#F3F4F6",
                      borderColor: isSelected ? theme.tint : "transparent",
                    },
                  ]}
                  onPress={() => setSelectedTopic(topic)}
                >
                  <Ionicons
                    name={topic.icon as any}
                    size={14}
                    color={isSelected ? "#fff" : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.topicChipText,
                      { color: isSelected ? "#fff" : theme.text },
                    ]}
                  >
                    {topic.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Messages Flow */}
          <ScrollView
            ref={scrollRef}
            style={styles.messagesContainer}
            contentContainerStyle={styles.messagesContent}
            showsVerticalScrollIndicator={false}
          >
            {messages.map((msg) => {
              const isAi = msg.role === "assistant";
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.messageWrapper,
                    isAi ? styles.aiWrapper : styles.userWrapper,
                  ]}
                >
                  {/* Correction Tip if present */}
                  {msg.correction ? (
                    <MotiView
                      from={{ opacity: 0, translateY: -4 }}
                      animate={{ opacity: 1, translateY: 0 }}
                      style={[
                        styles.correctionCard,
                        {
                          backgroundColor: isDark
                            ? "rgba(245,158,11,0.12)"
                            : Palette.amber50,
                          borderColor: isDark
                            ? "rgba(245,158,11,0.3)"
                            : Palette.amber100,
                        },
                      ]}
                    >
                      <Ionicons
                        name="bulb"
                        size={15}
                        color={Palette.amber500}
                      />
                      <Text
                        style={[
                          styles.correctionText,
                          { color: Palette.amber600 },
                        ]}
                      >
                        {msg.correction}
                      </Text>
                    </MotiView>
                  ) : null}

                  {/* Message Bubble */}
                  <View
                    style={[
                      styles.bubble,
                      isAi
                        ? [
                            styles.aiBubble,
                            {
                              backgroundColor: isDark
                                ? "rgba(99,102,241,0.15)"
                                : Palette.indigo50,
                              borderColor: isDark
                                ? "rgba(99,102,241,0.3)"
                                : Palette.indigo100,
                            },
                          ]
                        : [
                            styles.userBubble,
                            { backgroundColor: theme.tint },
                          ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.bubbleText,
                        { color: isAi ? theme.text : "#fff" },
                      ]}
                    >
                      {msg.text}
                    </Text>

                    {/* AI Translation and Audio row */}
                    {isAi && (
                      <View style={styles.bubbleActionRow}>
                        {msg.translation ? (
                          <Text
                            style={[
                              styles.translationText,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {msg.translation}
                          </Text>
                        ) : null}

                        <TouchableOpacity
                          style={[
                            styles.speakMsgBtn,
                            {
                              backgroundColor: isDark
                                ? "rgba(99,102,241,0.2)"
                                : "#fff",
                            },
                          ]}
                          onPress={() => speakMessage(msg.text)}
                          hitSlop={UI.hitSlop}
                        >
                          <Ionicons
                            name="volume-medium"
                            size={14}
                            color={theme.tint}
                          />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}

            {isSending && (
              <View style={[styles.aiWrapper, { paddingLeft: 8 }]}>
                <View
                  style={[
                    styles.aiBubble,
                    {
                      backgroundColor: isDark
                        ? "rgba(99,102,241,0.12)"
                        : Palette.indigo50,
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                    },
                  ]}
                >
                  <ActivityIndicator size="small" color={theme.tint} />
                </View>
              </View>
            )}
          </ScrollView>

          {/* Input & Voice Controls */}
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: theme.card,
                borderTopColor: theme.border,
              },
            ]}
          >
            <TouchableOpacity
              style={[
                styles.micBtn,
                {
                  backgroundColor: isListening
                    ? Palette.rose500
                    : isDark
                    ? "rgba(16,185,129,0.18)"
                    : Palette.emerald50,
                },
              ]}
              onPress={isListening ? stopListening : startListening}
            >
              <Ionicons
                name={isListening ? "mic" : "mic-outline"}
                size={20}
                color={isListening ? "#fff" : Palette.emerald500}
              />
            </TouchableOpacity>

            <TextInput
              style={[
                styles.textInput,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                },
              ]}
              placeholder={
                isListening
                  ? "Tinglanmoqda, gapiring..."
                  : "Inglizcha javob yozing..."
              }
              placeholderTextColor={theme.muted}
              value={inputText}
              onChangeText={setInputText}
              onSubmitEditing={() => handleSend()}
              returnKeyType="send"
            />

            <TouchableOpacity
              style={[
                styles.sendBtn,
                {
                  backgroundColor: inputText.trim()
                    ? theme.tint
                    : theme.surfaceSubtle,
                },
              ]}
              onPress={() => handleSend()}
              disabled={!inputText.trim() || isSending}
            >
              <Ionicons
                name="arrow-up"
                size={18}
                color={inputText.trim() ? "#fff" : theme.muted}
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 14,
  },
  card: {
    width: "100%",
    maxWidth: 580,
    height: "90%",
    borderRadius: UI.borderRadius.xl,
    borderWidth: 1,
    display: "flex",
    flexDirection: "column",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    ...Typography.headingSmall,
    fontWeight: "800",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(16,185,129,0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: UI.borderRadius.pill,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Palette.emerald500,
  },
  liveText: {
    ...Typography.caption,
    fontSize: 10,
    fontWeight: "800",
    color: Palette.emerald600,
  },
  subtitle: {
    ...Typography.caption,
    marginTop: 1,
  },
  headerToolBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  topicScroll: {
    maxHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(0,0,0,0.06)",
  },
  topicScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: "center",
  },
  topicChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: UI.borderRadius.pill,
    borderWidth: 1,
  },
  topicChipText: {
    ...Typography.caption,
    fontWeight: "700",
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    gap: 12,
  },
  messageWrapper: {
    maxWidth: "85%",
  },
  aiWrapper: {
    alignSelf: "flex-start",
  },
  userWrapper: {
    alignSelf: "flex-end",
  },
  bubble: {
    padding: 12,
    borderRadius: UI.borderRadius.large,
  },
  aiBubble: {
    borderWidth: 1,
    borderBottomLeftRadius: UI.borderRadius.xs,
  },
  userBubble: {
    borderBottomRightRadius: UI.borderRadius.xs,
  },
  bubbleText: {
    ...Typography.bodyMedium,
    lineHeight: 22,
  },
  bubbleActionRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(0,0,0,0.06)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  translationText: {
    ...Typography.caption,
    flex: 1,
    lineHeight: 16,
    fontStyle: "italic",
  },
  speakMsgBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  correctionCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 10,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
    marginBottom: 6,
  },
  correctionText: {
    ...Typography.caption,
    flex: 1,
    lineHeight: 16,
    fontWeight: "600",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  textInput: {
    flex: 1,
    height: 40,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
    paddingHorizontal: 12,
    ...Typography.bodySmall,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
