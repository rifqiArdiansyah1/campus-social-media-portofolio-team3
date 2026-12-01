import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { X, ShieldAlert } from 'lucide-react-native';
import { colors } from '../../theme/colors';

export interface StaffDecisionModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel: string;
  requireReason?: boolean;
  minLength?: number;
  variant?: 'primary' | 'danger';
  placeholder?: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function StaffDecisionModal({
  visible,
  title,
  subtitle,
  confirmLabel,
  requireReason = true,
  minLength = 5,
  variant = 'danger',
  placeholder = 'Tuliskan catatan/alasan tindakan (minimal 5 karakter)...',
  isSubmitting = false,
  onClose,
  onConfirm,
}: StaffDecisionModalProps) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!visible) {
      setReason('');
    }
  }, [visible]);

  const trimmed = reason.trim();
  const isTooShortWhenProvided = trimmed.length > 0 && trimmed.length < minLength;
  const isValid = requireReason ? trimmed.length >= minLength : trimmed.length === 0 || trimmed.length >= minLength;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <ShieldAlert size={18} color={variant === 'danger' ? colors.dangerText : colors.primary} />
              <Text style={styles.title}>{title}</Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={isSubmitting} style={styles.closeBtn}>
              <X size={20} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          </View>

          {Boolean(subtitle) && <Text style={styles.subtitle}>{subtitle}</Text>}

          <Text style={styles.label}>
            Alasan / Catatan Staf {requireReason ? `(Wajib min ${minLength} karakter)` : `(Opsional; jika diisi min ${minLength} karakter)`}
          </Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder={placeholder}
            placeholderTextColor="#94A3B8"
            multiline
            numberOfLines={4}
            maxLength={1000}
            style={[styles.input, isTooShortWhenProvided && styles.inputError]}
          />

          {isTooShortWhenProvided && (
            <Text style={styles.errorText}>Minimal {minLength} karakter diperlukan oleh sistem audit.</Text>
          )}

          <View style={styles.actions}>
            <TouchableOpacity onPress={onClose} disabled={isSubmitting} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Batal</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => isValid && onConfirm(trimmed)}
              disabled={!isValid || isSubmitting}
              style={[
                styles.confirmBtn,
                variant === 'danger' ? styles.dangerBtn : styles.primaryBtn,
                (!isValid || isSubmitting) && styles.disabledBtn,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmText}>{confirmLabel}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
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
  subtitle: {
    fontSize: 12.5,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    padding: 10,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: 13.5,
    color: colors.onSurface,
    backgroundColor: colors.surfaceCanvas,
  },
  inputError: {
    borderColor: colors.dangerText,
  },
  errorText: {
    fontSize: 11.5,
    color: colors.dangerText,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  dangerBtn: {
    backgroundColor: colors.dangerText,
  },
  primaryBtn: {
    backgroundColor: colors.primary,
  },
  disabledBtn: {
    opacity: 0.5,
  },
  confirmText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
