import { Palette, UI, Shadows, Typography, ComponentTokens } from "@/constants/theme";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { deleteWord } from "@/storage/wordStorage";
import { Word } from "@/types/Word";
import { MotiView } from "@/utils/moti-wrapper";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Speech from 'expo-speech';
import React, { useState } from "react";
import { Alert, ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { explainWordWithAi, WordAiDetails, evaluateUserSentenceWithAi, SentenceEvaluationResult } from "@/services/geminiService";
import Toast from "react-native-toast-message";

type Mode = 'uz-en' | 'en-uz' | 'uz-ru' | 'ru-uz' | 'en-ru' | 'ru-en';

const MODE_COLORS: Record<Mode, string> = {
  "uz-en": Palette.emerald500,
  "en-uz": '#3B82F6',
  "uz-ru": Palette.amber500,
  "ru-uz": '#8B5CF6',
  "en-ru": '#EC4899',
  "ru-en": '#14B8A6',
};

const MODE_LABELS: Record<Mode, string> = {
  "uz-en": "UZ→EN",
  "en-uz": "EN→UZ",
  "uz-ru": "UZ→RU",
  "ru-uz": "RU→UZ",
  "en-ru": "EN→RU",
  "ru-en": "RU→EN",
};

export default function WordCard({
  word,
  onRefresh,
  index = 0,
  isMultiSelectMode = false,
  isSelected = false,
  onSelect,
}: {
  word: Word;
  onRefresh?: () => void;
  index?: number;
  isMultiSelectMode?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const { t } = useLanguage();
  const { theme, isDark } = useTheme();
  const showUz = !!word.uz;
  const showEn = !!word.en;
  const showRu = !!word.ru;

  const modeColor = MODE_COLORS[word.mode as Mode] ?? theme.tint;
  const modeLabel = MODE_LABELS[word.mode as Mode] ?? word.mode;

  const [showAiDetails, setShowAiDetails] = useState(false);
  const [aiDetails, setAiDetails] = useState<WordAiDetails | null>(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);

  const handleToggleAi = async () => {
    if (showAiDetails) {
      setShowAiDetails(false);
      return;
    }

    if (aiDetails) {
      setShowAiDetails(true);
      return;
    }

    try {
      setIsLoadingAi(true);
      const targetWord = word.en || word.uz || word.ru || '';
      const details = await explainWordWithAi(targetWord, word.mode);
      setAiDetails(details);
      setShowAiDetails(true);
    } catch {
      Toast.show({
        type: "error",
        text1: "AI xatolik",
        text2: "So'z ma'lumotlarini yuklab bo'lmadi",
      });
    } finally {
      setIsLoadingAi(false);
    }
  };

  const [showSentencePractice, setShowSentencePractice] = useState(false);
  const [userSentence, setUserSentence] = useState("");
  const [isEvaluatingSentence, setIsEvaluatingSentence] = useState(false);
  const [sentenceEvalResult, setSentenceEvalResult] = useState<SentenceEvaluationResult | null>(null);

  const handleEvaluateSentence = async () => {
    if (!userSentence.trim()) return;
    try {
      setIsEvaluatingSentence(true);
      const targetWord = word.en || word.uz || word.ru || "";
      const lang = word.mode?.includes("ru") ? "Russian" : "English";
      const result = await evaluateUserSentenceWithAi(targetWord, userSentence, lang);
      setSentenceEvalResult(result);
    } catch {
      Toast.show({
        type: "error",
        text1: "AI tekshiruvida xatolik",
        text2: "Gapni tahlil qilib bo'lmadi",
      });
    } finally {
      setIsEvaluatingSentence(false);
    }
  };

  const handleDelete = () => {
    const performDelete = async () => {
      await deleteWord(word.id);
      Toast.show({
        type: "success",
        text1: t("deleted"),
        text2: t("wordRemoved"),
      });
      if (onRefresh) onRefresh();
    };

    if (Platform.OS === "web") {
      const confirmed = window.confirm(t("areYouSure"));
      if (confirmed) {
        performDelete();
      }
    } else {
      Alert.alert(t("deleteWord"), t("areYouSure"), [
        { text: t("no"), style: "cancel" },
        { text: t("yes"), style: "destructive", onPress: performDelete },
      ]);
    }
  };

  const handleEdit = () => {
    router.push({
      pathname: "/(tabs)/add-word",
      params: {
        id: word.id,
        uz: word.uz,
        en: word.en,
        ru: word.ru,
        mode: word.mode,
      },
    });
  };

  const speak = (text: string, lang: string) => {
    Speech.speak(text, {
      language: lang,
      pitch: 1.0,
      rate: 0.9,
    });
  };

  // Get primary text for the avatar letter
  const primaryText = word.uz || word.en || word.ru || '?';

  return (
    <MotiView
      from={{ opacity: 0, translateY: 12 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: "timing", duration: 250, delay: Math.min(index * 40, 200) }}
    >
      <Pressable
        onPress={isMultiSelectMode ? onSelect : undefined}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: isSelected
              ? (isDark ? 'rgba(99, 102, 241, 0.12)' : Palette.indigo50)
              : theme.card,
            borderColor: isSelected ? theme.tint : theme.border,
            borderWidth: isSelected ? 1.5 : 1,
            transform: [{ scale: pressed && isMultiSelectMode ? 0.98 : 1 }],
          },
          isDark ? Shadows.dark.sm : Shadows.light.sm,
        ]}
      >
        {/* Left side: Avatar + Content */}
        <View style={styles.mainRow}>
          {/* Multi-select checkbox */}
          {isMultiSelectMode && (
            <View style={styles.checkboxContainer}>
              <View
                style={[
                  styles.checkbox,
                  {
                    backgroundColor: isSelected ? theme.tint : 'transparent',
                    borderColor: isSelected ? theme.tint : theme.muted,
                  },
                ]}
              >
                {isSelected && (
                  <Ionicons name="checkmark" size={14} color="#fff" />
                )}
              </View>
            </View>
          )}

          {/* Word Avatar */}
          <View style={[styles.avatar, { backgroundColor: modeColor + '15' }]}>
            <Text style={[styles.avatarText, { color: modeColor }]}>
              {primaryText.charAt(0).toUpperCase()}
            </Text>
          </View>

          {/* Word Content */}
          <View style={styles.contentArea}>
            {/* Mode Badge */}
            <View style={[styles.modeBadge, { backgroundColor: modeColor + '12' }]}>
              <View style={[styles.modeDot, { backgroundColor: modeColor }]} />
              <Text style={[styles.modeBadgeText, { color: modeColor }]}>{modeLabel}</Text>
            </View>

            {/* Translations */}
            <View style={styles.translationsContainer}>
              {showEn && (
                <View style={styles.langRow}>
                  <Text style={[styles.langLabel, { color: theme.tint }]}>EN</Text>
                  <Text style={[styles.wordText, { color: theme.text }]} numberOfLines={1}>
                    {word.en}
                  </Text>
                  {!isMultiSelectMode && (
                    <TouchableOpacity
                      onPress={() => word.en && speak(word.en, 'en-US')}
                      style={[styles.speakBtn, { backgroundColor: isDark ? 'rgba(99,102,241,0.1)' : Palette.indigo50 }]}
                      hitSlop={UI.hitSlop}
                    >
                      <Ionicons name="volume-medium" size={14} color={theme.tint} />
                    </TouchableOpacity>
                  )}
                </View>
              )}
              {showUz && (
                <View style={styles.langRow}>
                  <Text style={[styles.langLabel, { color: Palette.emerald500 }]}>UZ</Text>
                  <Text style={[styles.wordText, { color: theme.text }]} numberOfLines={1}>
                    {word.uz}
                  </Text>
                  {!isMultiSelectMode && (
                    <TouchableOpacity
                      onPress={() => word.uz && speak(word.uz, 'uz-UZ')}
                      style={[styles.speakBtn, { backgroundColor: isDark ? 'rgba(16,185,129,0.1)' : Palette.emerald50 }]}
                      hitSlop={UI.hitSlop}
                    >
                      <Ionicons name="volume-medium" size={14} color={Palette.emerald500} />
                    </TouchableOpacity>
                  )}
                </View>
              )}
              {showRu && (
                <View style={styles.langRow}>
                  <Text style={[styles.langLabel, { color: Palette.amber500 }]}>RU</Text>
                  <Text style={[styles.wordText, { color: theme.text }]} numberOfLines={1}>
                    {word.ru}
                  </Text>
                  {!isMultiSelectMode && (
                    <TouchableOpacity
                      onPress={() => word.ru && speak(word.ru, 'ru-RU')}
                      style={[styles.speakBtn, { backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : Palette.amber50 }]}
                      hitSlop={UI.hitSlop}
                    >
                      <Ionicons name="volume-medium" size={14} color={Palette.amber500} />
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Action buttons */}
        {!isMultiSelectMode && (
          <View style={styles.actions}>
            <TouchableOpacity
              onPress={handleToggleAi}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: isDark ? "rgba(99,102,241,0.18)" : Palette.indigo50,
                  borderColor: theme.tint,
                  borderWidth: showAiDetails ? 1 : 0,
                },
              ]}
              hitSlop={UI.hitSlop}
            >
              {isLoadingAi ? (
                <ActivityIndicator size="small" color={theme.tint} />
              ) : (
                <Ionicons name="sparkles" size={15} color={theme.tint} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleEdit}
              style={[styles.actionBtn, { backgroundColor: isDark ? 'rgba(99,102,241,0.1)' : Palette.indigo50 }]}
              hitSlop={UI.hitSlop}
            >
              <Ionicons name="pencil" size={16} color={theme.tint} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleDelete}
              style={[styles.actionBtn, { backgroundColor: isDark ? 'rgba(244,63,94,0.1)' : Palette.rose50 }]}
              hitSlop={UI.hitSlop}
            >
              <Ionicons name="trash" size={16} color={Palette.rose500} />
            </TouchableOpacity>
          </View>
        )}

        {/* AI Details Box */}
        {showAiDetails && aiDetails && (
          <MotiView
            from={{ opacity: 0, translateY: -6 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={{ type: "timing", duration: 250 }}
            style={[
              styles.aiDetailsContainer,
              {
                backgroundColor: isDark ? "rgba(99,102,241,0.08)" : Palette.indigo50,
                borderColor: isDark ? "rgba(99,102,241,0.2)" : Palette.indigo100,
              },
            ]}
          >
            <View style={styles.aiDetailsHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Ionicons name="sparkles" size={14} color={theme.tint} />
                <Text style={[styles.aiDetailsTitle, { color: theme.tint }]}>
                  AI Tahlili
                </Text>
              </View>
              {aiDetails.phonetic ? (
                <Text style={[styles.aiPhonetic, { color: theme.textSecondary }]}>
                  {aiDetails.phonetic}
                </Text>
              ) : null}
              {aiDetails.partOfSpeech ? (
                <View style={[styles.partOfSpeechBadge, { backgroundColor: theme.surfaceSubtle }]}>
                  <Text style={[styles.partOfSpeechText, { color: theme.textTertiary }]}>
                    {aiDetails.partOfSpeech}
                  </Text>
                </View>
              ) : null}
            </View>

            {aiDetails.definition ? (
              <Text style={[styles.aiDefinition, { color: theme.text }]}>
                {aiDetails.definition}
              </Text>
            ) : null}

            {aiDetails.exampleSentence ? (
              <View style={styles.aiExampleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.aiExampleText, { color: theme.text }]}>
                    {`"${aiDetails.exampleSentence}"`}
                  </Text>
                  {aiDetails.exampleTranslation ? (
                    <Text style={[styles.aiExampleTrans, { color: theme.textSecondary }]}>
                      {aiDetails.exampleTranslation}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={[styles.aiSpeakBtn, { backgroundColor: isDark ? "rgba(99,102,241,0.2)" : Palette.indigo100 }]}
                  onPress={() => {
                    const isRussian = (word.mode && word.mode.includes("ru")) || (!word.en && !!word.ru);
                    speak(aiDetails.exampleSentence, isRussian ? "ru-RU" : "en-US");
                  }}
                  hitSlop={UI.hitSlop}
                >
                  <Ionicons name="volume-medium" size={15} color={theme.tint} />
                </TouchableOpacity>
              </View>
            ) : null}

            {aiDetails.mnemonics ? (
              <View style={styles.mnemonicRow}>
                <Ionicons name="bulb-outline" size={14} color={Palette.amber500} />
                <Text style={[styles.mnemonicText, { color: Palette.amber600 }]}>
                  {aiDetails.mnemonics}
                </Text>
              </View>
            ) : null}

            {/* Sentence Practice Toggle & Section */}
            <View style={styles.practiceSection}>
              <TouchableOpacity
                style={[
                  styles.practiceToggleBtn,
                  {
                    backgroundColor: showSentencePractice
                      ? theme.tint + "18"
                      : isDark
                      ? "rgba(255,255,255,0.06)"
                      : "#F3F4F6",
                    borderColor: showSentencePractice ? theme.tint : "transparent",
                  },
                ]}
                onPress={() => setShowSentencePractice(!showSentencePractice)}
                hitSlop={UI.hitSlop}
              >
                <Ionicons
                  name="create-outline"
                  size={15}
                  color={showSentencePractice ? theme.tint : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.practiceToggleText,
                    {
                      color: showSentencePractice ? theme.tint : theme.text,
                    },
                  ]}
                >
                  {showSentencePractice
                    ? "Mashqni yopish"
                    : "✍️ Shu so'z bilan gap tuzib ko'ring"}
                </Text>
                <Ionicons
                  name={showSentencePractice ? "chevron-up" : "chevron-down"}
                  size={15}
                  color={showSentencePractice ? theme.tint : theme.textSecondary}
                />
              </TouchableOpacity>

              {showSentencePractice && (
                <MotiView
                  from={{ opacity: 0, translateY: -6 }}
                  animate={{ opacity: 1, translateY: 0 }}
                  style={[
                    styles.practiceContainer,
                    {
                      backgroundColor: isDark
                        ? "rgba(255,255,255,0.03)"
                        : "#FAFAFA",
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.practicePrompt, { color: theme.textSecondary }]}>
                    {`"${word.en || word.uz || word.ru}" so'zi ishtirokida gap yozing:`}
                  </Text>

                  <View
                    style={[
                      styles.practiceInputRow,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                  >
                    <TextInput
                      style={[styles.practiceInput, { color: theme.text }]}
                      placeholder="Gapingizni yozing..."
                      placeholderTextColor={theme.muted}
                      value={userSentence}
                      onChangeText={setUserSentence}
                      onSubmitEditing={handleEvaluateSentence}
                      returnKeyType="done"
                    />

                    <TouchableOpacity
                      style={[
                        styles.practiceCheckBtn,
                        {
                          backgroundColor: userSentence.trim()
                            ? theme.tint
                            : theme.surfaceSubtle,
                        },
                      ]}
                      onPress={handleEvaluateSentence}
                      disabled={isEvaluatingSentence || !userSentence.trim()}
                    >
                      {isEvaluatingSentence ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Ionicons
                          name="sparkles"
                          size={14}
                          color={userSentence.trim() ? "#fff" : theme.muted}
                        />
                      )}
                    </TouchableOpacity>
                  </View>

                  {/* Evaluation Result */}
                  {sentenceEvalResult && (
                    <MotiView
                      from={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      style={[
                        styles.evalResultCard,
                        {
                          backgroundColor:
                            sentenceEvalResult.score >= 80
                              ? isDark
                                ? "rgba(16,185,129,0.12)"
                                : Palette.emerald50
                              : sentenceEvalResult.score >= 50
                              ? isDark
                                ? "rgba(245,158,11,0.12)"
                                : Palette.amber50
                              : isDark
                              ? "rgba(244,63,94,0.12)"
                              : Palette.rose50,
                          borderColor:
                            sentenceEvalResult.score >= 80
                              ? Palette.emerald500 + "40"
                              : sentenceEvalResult.score >= 50
                              ? Palette.amber500 + "40"
                              : Palette.rose500 + "40",
                        },
                      ]}
                    >
                      {/* Score Badge */}
                      <View style={styles.evalScoreRow}>
                        <View
                          style={[
                            styles.evalBadge,
                            {
                              backgroundColor:
                                sentenceEvalResult.score >= 80
                                  ? Palette.emerald500
                                  : sentenceEvalResult.score >= 50
                                  ? Palette.amber500
                                  : Palette.rose500,
                            },
                          ]}
                        >
                          <Text style={styles.evalBadgeText}>
                            {sentenceEvalResult.score}/100 ball
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.evalVerdict,
                            {
                              color:
                                sentenceEvalResult.score >= 80
                                  ? Palette.emerald600
                                  : sentenceEvalResult.score >= 50
                                  ? Palette.amber600
                                  : Palette.rose600,
                            },
                          ]}
                        >
                          {sentenceEvalResult.score >= 80
                            ? "A'lo darajada! 🎉"
                            : sentenceEvalResult.score >= 50
                            ? "Yaxshi urinish! 👍"
                            : "Yana bir bor urinib ko'ring! 💪"}
                        </Text>
                      </View>

                      {/* Explanation Feedback */}
                      <Text style={[styles.evalFeedbackText, { color: theme.text }]}>
                        {sentenceEvalResult.feedback}
                      </Text>

                      {/* Corrected sentence if exists */}
                      {sentenceEvalResult.correctedSentence &&
                      sentenceEvalResult.correctedSentence.toLowerCase() !==
                        userSentence.trim().toLowerCase() ? (
                        <View style={styles.evalCorrectedRow}>
                          <Text style={[styles.evalLabel, { color: theme.textSecondary }]}>
                            Tuzatilgan shakli:
                          </Text>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                            <Text style={[styles.evalCorrectedText, { color: theme.text, flex: 1 }]}>
                              {`"${sentenceEvalResult.correctedSentence}"`}
                            </Text>
                            <TouchableOpacity
                              onPress={() =>
                                speak(
                                  sentenceEvalResult.correctedSentence,
                                  word.mode?.includes("ru") ? "ru-RU" : "en-US"
                                )
                              }
                              style={[styles.aiSpeakBtn, { backgroundColor: isDark ? "rgba(99,102,241,0.2)" : Palette.indigo100 }]}
                              hitSlop={UI.hitSlop}
                            >
                              <Ionicons name="volume-medium" size={14} color={theme.tint} />
                            </TouchableOpacity>
                          </View>
                        </View>
                      ) : null}

                      {/* Better Alternatives */}
                      {sentenceEvalResult.betterAlternatives?.length > 0 && (
                        <View style={styles.evalAltContainer}>
                          <Text style={[styles.evalLabel, { color: theme.textSecondary }]}>
                            Tabiiyroq aytish usullari:
                          </Text>
                          {sentenceEvalResult.betterAlternatives.map((alt, idx) => (
                            <Text key={idx} style={[styles.evalAltItem, { color: theme.textSecondary }]}>
                              • {alt}
                            </Text>
                          ))}
                        </View>
                      )}
                    </MotiView>
                  )}
                </MotiView>
              )}
            </View>
          </MotiView>
        )}
      </Pressable>
    </MotiView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: UI.borderRadius.xl,
    padding: UI.spacing.md,
    marginBottom: UI.spacing.sm + 2,
    borderWidth: 1,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  avatar: {
    width: ComponentTokens.avatar.medium,
    height: ComponentTokens.avatar.medium,
    borderRadius: UI.borderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '800',
  },
  contentArea: {
    flex: 1,
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: UI.borderRadius.xs,
    gap: 4,
    marginBottom: 8,
  },
  modeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  modeBadgeText: {
    ...Typography.caption,
    fontWeight: '700',
  },
  translationsContainer: {
    gap: 6,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langLabel: {
    ...Typography.caption,
    fontWeight: '800',
    width: 22,
    textAlign: 'center',
  },
  wordText: {
    ...Typography.bodyMedium,
    fontWeight: '600',
    flex: 1,
  },
  speakBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.06)',
  },
  actionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxContainer: {
    justifyContent: 'center',
    paddingTop: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  aiDetailsContainer: {
    marginTop: 12,
    padding: 12,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
    gap: 8,
  },
  aiDetailsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  aiDetailsTitle: {
    ...Typography.labelSmall,
    fontWeight: "800",
  },
  aiPhonetic: {
    ...Typography.caption,
    fontStyle: "italic",
  },
  partOfSpeechBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: UI.borderRadius.pill,
  },
  partOfSpeechText: {
    ...Typography.caption,
    fontSize: 10,
    fontWeight: "700",
  },
  aiDefinition: {
    ...Typography.bodySmall,
    lineHeight: 18,
  },
  aiExampleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  aiExampleText: {
    ...Typography.bodySmall,
    fontStyle: "italic",
    fontWeight: "500",
  },
  aiExampleTrans: {
    ...Typography.caption,
    marginTop: 2,
  },
  aiSpeakBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  mnemonicRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 4,
  },
  mnemonicText: {
    ...Typography.caption,
    fontWeight: "600",
    flexShrink: 1,
  },

  // Sentence practice styles
  practiceSection: {
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(0,0,0,0.08)",
    paddingTop: 8,
  },
  practiceToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
    gap: 6,
  },
  practiceToggleText: {
    ...Typography.caption,
    fontWeight: "700",
    flex: 1,
  },
  practiceContainer: {
    marginTop: 8,
    padding: 10,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
  },
  practicePrompt: {
    ...Typography.caption,
    fontWeight: "600",
    marginBottom: 6,
  },
  practiceInputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: UI.borderRadius.medium,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
  },
  practiceInput: {
    flex: 1,
    ...Typography.bodySmall,
    paddingVertical: 4,
  },
  practiceCheckBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  evalResultCard: {
    marginTop: 10,
    padding: 10,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
    gap: 6,
  },
  evalScoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  evalBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: UI.borderRadius.pill,
  },
  evalBadgeText: {
    color: "#fff",
    ...Typography.caption,
    fontWeight: "800",
    fontSize: 11,
  },
  evalVerdict: {
    ...Typography.caption,
    fontWeight: "700",
  },
  evalFeedbackText: {
    ...Typography.bodySmall,
    lineHeight: 18,
  },
  evalCorrectedRow: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  evalLabel: {
    ...Typography.caption,
    fontWeight: "700",
    fontSize: 11,
  },
  evalCorrectedText: {
    ...Typography.bodySmall,
    fontWeight: "600",
    fontStyle: "italic",
  },
  evalAltContainer: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  evalAltItem: {
    ...Typography.caption,
    marginTop: 2,
    lineHeight: 16,
  },
});
