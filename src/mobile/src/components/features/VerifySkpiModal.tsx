import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { CheckCircle2, Search, ShieldCheck, X, AlertCircle } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { SkpiTranscriptVerifyResponse } from '../../api/types';

export interface VerifySkpiModalProps {
  visible: boolean;
  initialCode?: string | null;
  onClose: () => void;
}

export function VerifySkpiModal({
  visible,
  initialCode,
  onClose,
}: VerifySkpiModalProps) {
  const [codeInput, setCodeInput] = useState(initialCode || '');
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [result, setResult] = useState<SkpiTranscriptVerifyResponse | null>(null);

  useEffect(() => {
    if (visible) {
      setCodeInput(initialCode || '');
      setResult(null);
      setErrorText(null);
    }
  }, [visible, initialCode]);

  const handleVerify = async () => {
    const cleaned = codeInput.trim();
    if (!cleaned || isLoading) return;
    try {
      setIsLoading(true);
      setErrorText(null);
      const res = await apiClient.get<SkpiTranscriptVerifyResponse>(
        `/skpi-transcripts/verify/${encodeURIComponent(cleaned)}`
      );
      setResult(res.data);
    } catch (err: any) {
      setResult(null);
      setErrorText(
        err?.message || 'Kode verifikasi tidak ditemukan atau Anda tidak memiliki akses.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <ShieldCheck size={18} color={colors.primary} />
              <Text style={styles.title}>Verifikasi Kode Transkrip SKPI</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          </View>

          <Text style={styles.infoNote}>
            Pemeriksaan membutuhkan akun aktif CampusFolio. NIM hanya ditampilkan kepada pemilik akun atau staf akademik berwenang.
          </Text>

          <View style={styles.inputRow}>
            <TextInput
              value={codeInput}
              onChangeText={setCodeInput}
              placeholder="Contoh: CF-SKPI-2026-..."
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              style={styles.input}
            />
            <TouchableOpacity
              onPress={handleVerify}
              disabled={!codeInput.trim() || isLoading}
              style={[styles.verifyBtn, (!codeInput.trim() || isLoading) && { opacity: 0.5 }]}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Search size={17} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>

          {Boolean(errorText) && (
            <View style={styles.errorBox}>
              <AlertCircle size={15} color={colors.dangerText} />
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          )}

          {Boolean(result) && (
            <View style={styles.resultCard}>
              <View style={styles.validBadge}>
                <CheckCircle2 size={16} color={colors.matchEmeraldText} />
                <Text style={styles.validText}>
                  {result!.is_valid ? 'Transkrip Terdaftar Resmi' : 'Tidak Valid'}
                </Text>
              </View>
              <Text style={styles.resName}>{result!.student_nama}</Text>
              <Text style={styles.resMeta}>
                {result!.student_jurusan || 'Program Studi'}
                {result!.student_angkatan ? ` • Angkatan ${result!.student_angkatan}` : ''}
              </Text>
              <Text style={styles.resMeta}>
                NIM:{' '}
                {result!.student_nim
                  ? result!.student_nim
                  : 'Disembunyikan (hanya pemilik & staf berwenang)'}
              </Text>
              <View style={styles.resStats}>
                <Text style={styles.resStatsText}>
                  {result!.total_poin} Poin SKPI • {result!.total_terverifikasi} Dokumen Terverifikasi
                </Text>
              </View>
              {Boolean(result!.issuer_role_label) && (
                <Text style={styles.resIssuer}>Penerbit: {result!.issuer_role_label}</Text>
              )}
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
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  closeBtn: {
    padding: 4,
  },
  infoNote: {
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.onSurfaceVariant,
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13.5,
    color: colors.onSurface,
    backgroundColor: colors.surfaceCanvas,
  },
  verifyBtn: {
    width: 44,
    height: 42,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.dangerBg,
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    fontSize: 12,
    color: colors.dangerText,
    flex: 1,
  },
  resultCard: {
    backgroundColor: colors.surfaceCanvas,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  validBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  validText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.matchEmeraldText,
  },
  resName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  resMeta: {
    fontSize: 12.5,
    color: colors.onSurfaceVariant,
  },
  resStats: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  resStatsText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primary,
  },
  resIssuer: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
});
