import React, { useState, useEffect, useCallback } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Speech from "expo-speech";
import { Palette, UI, Typography, Shadows } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { Word } from "@/types/Word";
import {
  generateVocabularyDiagnosticsWithAi,
  AiDiagnosticsResult,
} from "@/services/geminiService";
import Toast from "react-native-toast-message";

interface AiDiagnosticsModalProps {
  visible: boolean;
  words: Word[];
  onClose: () => void;
}

export default function AiDiagnosticsModal({
  visible,
  words,
  onClose,
}: AiDiagnosticsModalProps) {
  const { theme, isDark } = useTheme();
  const [isLoading, setIsLoading] = useState(false);
  const [data, setData] = useState<AiDiagnosticsResult | null>(null);

  const runDiagnostics = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await generateVocabularyDiagnosticsWithAi(words);
      setData(res);
    } catch {
      Toast.show({
        type: "error",
        text1: "Diagnostika xatosi",
        text2: "Ma'lumotlarni tahlil qilib bo'lmadi",
      });
    } finally {
      setIsLoading(false);
    }
  }, [words]);

  useEffect(() => {
    if (visible && words.length > 0 && !data) {
      runDiagnostics();
    }
  }, [visible, words.length, data, runDiagnostics]);

  const speakWord = (text: string) => {
    Speech.speak(text, {
      language: "en-US",
      pitch: 1.0,
      rate: 0.9,
    });
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return Palette.emerald500;
    if (score >= 60) return Palette.amber500;
    return Palette.rose500;
  };

  const handleStartReview = () => {
    onClose();
    router.push("/(tabs)/quiz");
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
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
                      ? "rgba(99,102,241,0.2)"
                      : Palette.indigo50,
                  },
                ]}
              >
                <Ionicons name="fitness" size={20} color={theme.tint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: theme.text }]}>
                  {"AI Lug'at Diagnostikasi"}
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  Xotirada saqlanish va zaif nuqtalar auditi
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceSubtle }]}
            >
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Body */}
          {isLoading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={theme.tint} />
              <Text style={[styles.loadingTitle, { color: theme.text }]}>
                {"Gemini AI lug'atingizni tahlil qilmoqda..."}
              </Text>
              <Text
                style={[styles.loadingSub, { color: theme.textSecondary }]}
              >
                SRS takrorlash intervallari va xotira salomatligi hisoblanmoqda
              </Text>
            </View>
          ) : data ? (
            <ScrollView
              style={styles.scroll}
              showsVerticalScrollIndicator={false}
            >
              {/* Score Banner */}
              <View
                style={[
                  styles.scoreBanner,
                  {
                    backgroundColor: isDark
                      ? "rgba(255,255,255,0.03)"
                      : "#FAFAFA",
                    borderColor: theme.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.scoreCircle,
                    {
                      borderColor: getScoreColor(data.healthScore),
                      backgroundColor: isDark
                        ? "rgba(0,0,0,0.2)"
                        : "#fff",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.scoreNumber,
                      { color: getScoreColor(data.healthScore) },
                    ]}
                  >
                    {data.healthScore}%
                  </Text>
                  <Text style={[styles.scoreLabel, { color: theme.textTertiary }]}>
                    Saqlanish
                  </Text>
                </View>

                <View style={{ flex: 1, paddingLeft: 12 }}>
                  <Text
                    style={[
                      styles.scoreStatusTitle,
                      { color: getScoreColor(data.healthScore) },
                    ]}
                  >
                    {data.healthScore >= 80
                      ? "Xotira salomatligi yuqori! 🌟"
                      : data.healthScore >= 60
                      ? "Yaxshi, ammo takrorlash kerak ⚡"
                      : "Shoshilinch takrorlash lozim 🚨"}
                  </Text>
                  <Text
                    style={[styles.summaryText, { color: theme.textSecondary }]}
                  >
                    {data.summary}
                  </Text>
                </View>
              </View>

              {/* Focus Words */}
              {data.focusWords?.length > 0 && (
                <View style={styles.section}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons
                      name="flame"
                      size={16}
                      color={Palette.rose500}
                    />
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      {"Diqqat talab qiluvchi so'zlar:"}
                    </Text>
                  </View>

                  <View style={styles.focusWordsList}>
                    {data.focusWords.map((item, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.focusWordCard,
                          {
                            backgroundColor: isDark
                              ? "rgba(244,63,94,0.08)"
                              : Palette.rose50,
                            borderColor: isDark
                              ? "rgba(244,63,94,0.2)"
                              : Palette.rose100,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.focusWordText,
                              { color: theme.text },
                            ]}
                          >
                            {item.word}
                          </Text>
                          <Text
                            style={[
                              styles.focusWordReason,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {item.reason}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={[
                            styles.speakBtn,
                            {
                              backgroundColor: isDark
                                ? "rgba(244,63,94,0.2)"
                                : "#fff",
                            },
                          ]}
                          onPress={() => speakWord(item.word)}
                          hitSlop={UI.hitSlop}
                        >
                          <Ionicons
                            name="volume-medium"
                            size={16}
                            color={Palette.rose500}
                          />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Weaknesses */}
              {data.identifiedWeaknesses?.length > 0 && (
                <View style={styles.section}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons
                      name="warning-outline"
                      size={16}
                      color={Palette.amber500}
                    />
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      Aniqlangan zaif jihatlar:
                    </Text>
                  </View>

                  {data.identifiedWeaknesses.map((w, idx) => (
                    <View key={idx} style={styles.bulletRow}>
                      <Text style={[styles.bulletDot, { color: Palette.amber500 }]}>
                        •
                      </Text>
                      <Text
                        style={[
                          styles.bulletText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {w}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Recommendations */}
              {data.recommendations?.length > 0 && (
                <View style={styles.section}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons
                      name="bulb-outline"
                      size={16}
                      color={theme.tint}
                    />
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      AI Tavsiyalari:
                    </Text>
                  </View>

                  {data.recommendations.map((rec, idx) => (
                    <View key={idx} style={styles.bulletRow}>
                      <Text style={[styles.bulletDot, { color: theme.tint }]}>
                        ✓
                      </Text>
                      <Text
                        style={[
                          styles.bulletText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {rec}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* CTA Practice Button */}
              <TouchableOpacity
                style={[
                  styles.ctaButton,
                  { backgroundColor: theme.tint },
                ]}
                onPress={handleStartReview}
                activeOpacity={0.85}
              >
                <Ionicons name="play" size={18} color="#fff" />
                <Text style={styles.ctaButtonText}>
                  {"Zaif so'zlar bo'yicha test topshirish"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            <View style={styles.loadingContainer}>
              <Text style={[styles.loadingTitle, { color: theme.text }]}>
                {"Hali so'zlar mavjud emas"}
              </Text>
              <Text
                style={[styles.loadingSub, { color: theme.textSecondary }]}
              >
                {"Tahlil qilish uchun avval bir nechta so'z qo'shing"}
              </Text>
            </View>
          )}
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
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 540,
    maxHeight: "88%",
    borderRadius: UI.borderRadius.xl,
    borderWidth: 1,
    padding: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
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
  subtitle: {
    ...Typography.caption,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingContainer: {
    paddingVertical: 50,
    alignItems: "center",
    gap: 12,
  },
  loadingTitle: {
    ...Typography.bodyMedium,
    fontWeight: "700",
    textAlign: "center",
  },
  loadingSub: {
    ...Typography.caption,
    textAlign: "center",
    maxWidth: 280,
  },
  scroll: {
    flexGrow: 0,
  },
  scoreBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: UI.borderRadius.large,
    borderWidth: 1,
    marginBottom: 16,
  },
  scoreCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3.5,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreNumber: {
    ...Typography.headingMedium,
    fontWeight: "800",
    lineHeight: 24,
  },
  scoreLabel: {
    ...Typography.caption,
    fontSize: 9,
    fontWeight: "700",
  },
  scoreStatusTitle: {
    ...Typography.labelMedium,
    fontWeight: "800",
    marginBottom: 4,
  },
  summaryText: {
    ...Typography.caption,
    lineHeight: 18,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  sectionTitle: {
    ...Typography.labelMedium,
    fontWeight: "700",
  },
  focusWordsList: {
    gap: 8,
  },
  focusWordCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 10,
    borderRadius: UI.borderRadius.medium,
    borderWidth: 1,
  },
  focusWordText: {
    ...Typography.bodyMedium,
    fontWeight: "700",
  },
  focusWordReason: {
    ...Typography.caption,
    marginTop: 2,
    fontSize: 11,
  },
  speakBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 6,
  },
  bulletDot: {
    fontWeight: "800",
    fontSize: 14,
  },
  bulletText: {
    ...Typography.caption,
    flex: 1,
    lineHeight: 18,
  },
  ctaButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: UI.borderRadius.medium,
    marginTop: 8,
    marginBottom: 8,
  },
  ctaButtonText: {
    color: "#fff",
    ...Typography.labelMedium,
    fontWeight: "700",
  },
});
