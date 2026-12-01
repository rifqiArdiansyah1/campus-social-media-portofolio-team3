import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Share,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  Share2,
  ShieldCheck,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient, API_BASE_URL } from '../../api/client';
import { SkpiTranscriptPreviewResponse } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import {
  formatSkpiCategoryLabel,
  sanitizePdfFilename,
} from '../../utils/skpiTranscriptHelpers';
import { VerifySkpiModal } from './VerifySkpiModal';
import { EmptyState } from '../common/EmptyState';

export interface SkpiTranscriptSheetProps {
  visible: boolean;
  targetUserId: number | null;
  onClose: () => void;
}

export function SkpiTranscriptSheet({
  visible,
  targetUserId,
  onClose,
}: SkpiTranscriptSheetProps) {
  const { token } = useAuth();
  const [isDownloading, setIsDownloading] = useState(false);
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);

  const {
    data: preview,
    isLoading,
    isError,
    error,
  } = useQuery<SkpiTranscriptPreviewResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.SKPI_TRANSCRIPT, targetUserId],
    queryFn: async () => {
      const res = await apiClient.get<SkpiTranscriptPreviewResponse>(
        `/users/${targetUserId}/skpi-transcript-preview`
      );
      return res.data;
    },
    enabled: visible && Boolean(targetUserId),
    staleTime: 30 * 1000,
  });

  const handleShareCode = async () => {
    if (!preview?.verification_code) return;
    try {
      await Share.share({
        message: `Kode Verifikasi Transkrip SKPI CampusFolio: ${preview.verification_code}`,
      });
    } catch {
      // Ignore cancel
    }
  };

  const handleDownloadAndSharePdf = async () => {
    if (!targetUserId || !preview?.can_download_pdf || !token || isDownloading) return;

    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      Alert.alert(
        'Tidak Didukung',
        'Fitur berbagi berkas PDF tidak tersedia pada perangkat ini.'
      );
      return;
    }

    const baseUrl = (apiClient.defaults.baseURL || API_BASE_URL).replace(/\/+$/, '');
    const pdfUrl = `${baseUrl}/users/${targetUserId}/skpi-transcript.pdf`;
    const safeFilename = sanitizePdfFilename(
      undefined,
      preview.student.nim || targetUserId
    );
    const destination = new File(Paths.cache, safeFilename);

    let downloadedFile: File | null = null;
    try {
      setIsDownloading(true);
      downloadedFile = await File.downloadFileAsync(pdfUrl, destination, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        idempotent: true,
      });

      await Sharing.shareAsync(downloadedFile.uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: 'Unduh & Bagikan Transkrip SKPI Resmi',
      });
    } catch (err: any) {
      Alert.alert(
        'Gagal Mengunduh PDF SKPI',
        err?.message || 'Tidak dapat mengunduh dokumen transkrip saat ini.'
      );
    } finally {
      setIsDownloading(false);
      // Always delete temporary PDF from cache (contains sensitive NIM data)
      try {
        if (downloadedFile?.exists) {
          downloadedFile.delete();
        } else if (destination.exists) {
          destination.delete();
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  const errStatus = (error as any)?.response?.status;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} accessibilityLabel="Tutup">
            <ArrowLeft size={22} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            Pratinjau Transkrip SKPI (PDF)
          </Text>
          <TouchableOpacity
            onPress={() => setIsVerifyOpen(true)}
            style={styles.verifyHeaderBtn}
            accessibilityLabel="Verifikasi kode SKPI"
          >
            <ShieldCheck size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Mempersiapkan pratinjau resmi...</Text>
          </View>
        ) : isError || !preview ? (
          <View style={styles.center}>
            <EmptyState
              title={
                errStatus === 403
                  ? 'Akses Ditolak'
                  : 'Pratinjau Transkrip Tidak Tersedia'
              }
              description={
                errStatus === 403
                  ? 'Dokumen SKPI resmi hanya dapat diakses oleh pemilik, Kaprodi se-prodi, atau Admin.'
                  : 'Tidak dapat memuat transkrip saat ini.'
              }
              actionTitle="Tutup"
              onAction={onClose}
            />
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.scrollContent}>
              {/* RBAC Privacy Notice */}
              <View style={styles.rbacBanner}>
                <Lock size={14} color={colors.primary} />
                <Text style={styles.rbacText}>
                  Dokumen resmi hanya dapat diunduh oleh Pemilik, Kaprodi se-prodi, & Admin.
                </Text>
              </View>

              {/* Official Paper Preview Card */}
              <View style={styles.paperCard}>
                <View style={styles.paperHeaderRow}>
                  <View style={styles.paperIcon}>
                    <Award size={20} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.paperBrand}>
                      CAMPUSFOLIO — TRANSKRIP SKPI RESMI
                    </Text>
                    <Text style={styles.studentName}>{preview.student.nama}</Text>
                    <Text style={styles.studentMeta}>
                      NIM: {preview.student.nim || '-'} • {preview.student.jurusan || 'Prodi'}
                      {preview.student.angkatan ? ` (${preview.student.angkatan})` : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.totalRow}>
                  <CheckCircle2 size={16} color={colors.matchEmeraldText} />
                  <Text style={styles.totalText}>
                    Total: {preview.total_poin} Poin Terverifikasi ({preview.total_terverifikasi}{' '}
                    Dokumen)
                  </Text>
                </View>

                {/* Category Breakdown */}
                <View style={styles.breakdownRow}>
                  <View style={styles.breakdownChip}>
                    <Text style={styles.breakdownText}>
                      SKPI: {preview.poin_per_kategori?.skpi ?? 0} pt
                    </Text>
                  </View>
                  <View style={styles.breakdownChip}>
                    <Text style={styles.breakdownText}>
                      Sertifikat: {preview.poin_per_kategori?.sertifikat ?? 0} pt
                    </Text>
                  </View>
                  <View style={styles.breakdownChip}>
                    <Text style={styles.breakdownText}>
                      Artikel: {preview.poin_per_kategori?.artikel_ilmiah ?? 0} pt
                    </Text>
                  </View>
                  <View style={styles.breakdownChip}>
                    <Text style={styles.breakdownText}>
                      Proyek: {preview.poin_per_kategori?.proyek ?? 0} pt
                    </Text>
                  </View>
                </View>

                {/* Verified Items List OR Zero-Verified Empty Guidance */}
                {(preview.items ?? []).length > 0 ? (
                  <View style={styles.itemsList}>
                    {(preview.items ?? []).map((item, idx) => (
                      <View key={item.portfolio_id} style={styles.itemRow}>
                        <View style={styles.indexCircle}>
                          <Text style={styles.indexText}>{idx + 1}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{item.judul}</Text>
                          <Text style={styles.itemMeta}>
                            {formatSkpiCategoryLabel(item.kategori)}
                            {item.nomor_dokumen_masked
                              ? ` • ${item.nomor_dokumen_masked}`
                              : ''}
                            {item.verifier_nama ? ` • Disetujui ${item.verifier_nama}` : ''}
                          </Text>
                        </View>
                        <View style={styles.poinPill}>
                          <Text style={styles.poinPillText}>{item.poin_skpi} Poin</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.zeroBox}>
                    <FileText size={20} color="#64748B" />
                    <Text style={styles.zeroText}>
                      {preview.disabled_reason ||
                        'Belum ada portofolio atau capaian berstatus Terverifikasi. Ajukan karya di tab Portofolio ke Kaprodi terlebih dahulu.'}
                    </Text>
                  </View>
                )}

                {/* Verification Code Footer (No external QR, with text share + verify modal) */}
                {Boolean(preview.verification_code) && (
                  <View style={styles.codeFooter}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.codeLabel}>KODE VERIFIKASI TRANSKRIP</Text>
                      <Text selectable style={styles.codeValue}>
                        {preview.verification_code}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={handleShareCode} style={styles.codeActionBtn}>
                      <Share2 size={14} color={colors.primary} />
                      <Text style={styles.codeActionText}>Bagikan Kode</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <TouchableOpacity
                onPress={() => setIsVerifyOpen(true)}
                style={styles.verifyTriggerRow}
              >
                <ShieldCheck size={16} color={colors.primary} />
                <Text style={styles.verifyTriggerText}>
                  Periksa Keaslian Kode Transkrip SKPI
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {/* Bottom Download Action Bar */}
            <View style={styles.bottomBar}>
              <TouchableOpacity
                onPress={handleDownloadAndSharePdf}
                disabled={!preview.can_download_pdf || isDownloading}
                style={[
                  styles.downloadBtn,
                  (!preview.can_download_pdf || isDownloading) && styles.downloadBtnDisabled,
                ]}
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Download size={17} color="#FFFFFF" />
                    <Text style={styles.downloadBtnText}>Unduh & Bagikan PDF Resmi</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </>
        )}

        <VerifySkpiModal
          visible={isVerifyOpen}
          initialCode={preview?.verification_code}
          onClose={() => setIsVerifyOpen(false)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    padding: 4,
  },
  topBarTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: colors.onSurface,
    flex: 1,
    textAlign: 'center',
  },
  verifyHeaderBtn: {
    padding: 4,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  rbacBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.brand[50],
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  rbacText: {
    fontSize: 11.5,
    color: colors.primary,
    flex: 1,
    lineHeight: 16,
  },
  paperCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 14,
  },
  paperHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  paperIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paperBrand: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.4,
  },
  studentName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.onSurface,
    marginTop: 2,
  },
  studentMeta: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.matchEmeraldBg,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
  },
  totalText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.matchEmeraldText,
  },
  breakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  breakdownChip: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  breakdownText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurface,
  },
  itemsList: {
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.surfaceCanvas,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  indexCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brand[50],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  indexText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  itemMeta: {
    fontSize: 11.5,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  poinPill: {
    backgroundColor: '#ECFDF5',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  poinPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.matchEmeraldText,
  },
  zeroBox: {
    alignItems: 'center',
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceCanvas,
    gap: 8,
  },
  zeroText: {
    fontSize: 12,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 17,
  },
  codeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  codeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  codeValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.onSurface,
    marginTop: 2,
  },
  codeActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.brand[50],
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  codeActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  verifyTriggerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingVertical: 10,
  },
  verifyTriggerText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  bottomBar: {
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 12,
  },
  downloadBtnDisabled: {
    opacity: 0.45,
  },
  downloadBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
