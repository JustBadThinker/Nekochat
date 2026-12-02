/**
 * CapabilityMatrixModal.tsx
 * Simple 1-screen Compatibility Matrix showing Supported / Unsupported / Unknown
 * across all content categories, with separate Model vs Provider evidence and opt-in testing.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Platform,
} from 'react-native';
import { X, ShieldCheck, Play, RotateCcw, Download, Trash2 } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetModal, BottomSheetScrollView } from './BottomSheetModal';
import { useTheme } from '../theme/ThemeContext';
import { ThemePalette, getThemeContrastColors } from '../theme/colors';
import {
  UiSkinTokens,
  getButtonSurfaceStyle,
  getCardSurfaceStyle,
  getPillSurfaceStyle,
} from '../theme/skins';
import type { ProviderConfig } from '../types';
import { confirmAction } from '../utils/platformAlert';
import { normalizeEndpointIdentity } from '../services/promptBudget';
import {
  buildEffectiveMatrix,
  CapabilityMatrixData,
  CapabilityStatus,
  createEmptyMatrixData,
  exportSafeCapabilityReport,
} from '../services/capabilityMatrix';
import {
  CAPABILITY_TEST_CONSENT_NOTICE,
  clearCapabilityMatrix,
  loadCapabilityMatrix,
  recordManualCapabilityResult,
  runCapabilityTests,
} from '../services/capabilityTester';
import { aiProviderService } from '../services/aiProviderService';

interface CapabilityMatrixModalProps {
  visible: boolean;
  onClose: () => void;
  config: ProviderConfig;
}

const STATUS_COLORS: Record<CapabilityStatus, { bg: string; text: string; label: string }> = {
  supported: { bg: 'rgba(16, 185, 129, 0.16)', text: '#34d399', label: 'Supported' },
  unsupported: { bg: 'rgba(239, 68, 68, 0.16)', text: '#f87171', label: 'Unsupported' },
  unknown: { bg: 'rgba(148, 163, 184, 0.14)', text: '#94a3b8', label: 'Unknown' },
};

export const CapabilityMatrixModal: React.FC<CapabilityMatrixModalProps> = ({
  visible,
  onClose,
  config,
}) => {
  const { palette, skin, contrast } = useTheme();
  const styles = useMemo(() => createStyles(palette, skin), [palette, skin]);
  const insets = useSafeAreaInsets();
  const [matrix, setMatrix] = useState<CapabilityMatrixData>(createEmptyMatrixData);
  const [filterStatus, setFilterStatus] = useState<'all' | CapabilityStatus>('all');
  const [consentChecked, setConsentChecked] = useState(false);
  const [running, setRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorText, setErrorText] = useState('');
  const [noticeText, setNoticeText] = useState('');
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (visible) {
      loadCapabilityMatrix().then(setMatrix).catch(() => {});
      setErrorText('');
      setNoticeText('');
    }
  }, [visible]);

  const modelId = config.model || config.defaultModel || 'unknown-model';
  const endpointIdentity = normalizeEndpointIdentity(config);

  const rows = useMemo(
    () => buildEffectiveMatrix(matrix, { modelId, endpointIdentity }),
    [matrix, modelId, endpointIdentity]
  );

  const counts = useMemo(() => {
    let supported = 0;
    let unsupported = 0;
    let unknown = 0;
    for (const r of rows) {
      if (r.effectiveStatus === 'supported') supported++;
      else if (r.effectiveStatus === 'unsupported') unsupported++;
      else unknown++;
    }
    return { supported, unsupported, unknown };
  }, [rows]);

  const filteredRows = useMemo(
    () => (filterStatus === 'all' ? rows : rows.filter(r => r.effectiveStatus === filterStatus)),
    [rows, filterStatus]
  );

  const handleRunTests = async (profile: 'quick' | 'full' | 'single', categoryIds?: string[]) => {
    if (running) return;
    if (!consentChecked) {
      setErrorText('Please check the consent box below before sending test prompts.');
      return;
    }
    setErrorText('');
    setNoticeText('');
    setRunning(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      const updated = await runCapabilityTests({
        config,
        profile,
        categoryIds,
        consentGranted: true,
        existingData: matrix,
        signal: controller.signal,
        transport: (cfg, prompt) => aiProviderService.probeCapabilityPrompt(cfg, prompt),
        onProgress: (done, total, label) => {
          setProgressText(`${done}/${total} · ${label}`);
        },
        onRecordSaved: nextMatrix => {
          setMatrix(nextMatrix);
        },
      });
      setMatrix(updated);
    } catch (err: any) {
      setErrorText(err?.message || 'Capability test failed');
    } finally {
      abortControllerRef.current = null;
      setRunning(false);
      setProgressText('');
    }
  };

  const handleCancelRun = () => {
    abortControllerRef.current?.abort();
  };

  const handleExportReport = async () => {
    const safeReport = exportSafeCapabilityReport(matrix);
    try {
      await Clipboard.setStringAsync(safeReport);
      setNoticeText('Sanitized capability report copied to clipboard.');
    } catch {
      setNoticeText('Prepared sanitized capability report (clipboard unavailable).');
    }
  };

  const handleResetMatrix = async () => {
    const confirmed = await confirmAction(
      'Reset Capability Matrix',
      'Clear all recorded model and provider compatibility results?',
      'Reset'
    );
    if (!confirmed) return;
    const empty = await clearCapabilityMatrix();
    setMatrix(empty);
    setNoticeText('Capability matrix reset.');
  };

  const handleCycleManual = async (catId: string, current: CapabilityStatus) => {
    const row = rows.find(r => r.category.id === catId);
    const nextModel: CapabilityStatus =
      current === 'unknown' ? 'supported' : current === 'supported' ? 'unsupported' : 'unknown';
    const nextProvider: CapabilityStatus =
      row && row.providerStatus !== 'unknown' && nextModel !== 'unknown'
        ? row.providerStatus
        : nextModel;
    const updated = await recordManualCapabilityResult({
      config,
      categoryId: catId,
      modelStatus: nextModel,
      providerStatus: nextProvider,
      notes: 'Manual user check',
      existingData: matrix,
    });
    setMatrix(updated);
  };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={{ paddingHorizontal: 0, paddingBottom: 0, height: '86%', maxHeight: '86%' }}
    >
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <ShieldCheck size={18} color={palette.accent} style={{ marginRight: 8 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Compatibility Matrix</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {modelId} · {endpointIdentity}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <TouchableOpacity onPress={handleExportReport} style={{ padding: 6 }} accessibilityLabel="Export safe report">
            <Download size={16} color="#9ca3af" />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleResetMatrix} style={{ padding: 6 }} accessibilityLabel="Reset matrix">
            <Trash2 size={16} color="#f87171" />
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} style={{ padding: 6 }}>
            <X size={18} color="#9ca3af" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Summary & Filter Pills */}
      <View style={styles.filterRow}>
        {([
          { id: 'all', label: `All (${rows.length})` },
          { id: 'supported', label: `Supported (${counts.supported})` },
          { id: 'unsupported', label: `Unsupported (${counts.unsupported})` },
          { id: 'unknown', label: `Unknown (${counts.unknown})` },
        ] as const).map(f => {
          const active = filterStatus === f.id;
          return (
            <TouchableOpacity
              key={f.id}
              onPress={() => setFilterStatus(f.id)}
              style={[
                styles.filterPill,
                active && { backgroundColor: palette.accent, borderColor: palette.accent },
              ]}
            >
              <Text style={[styles.filterText, active && { color: '#000', fontWeight: '700' }]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.hintBar}>
        Tap ↻ to run a single probe · Long-press a badge to set manually
      </Text>

      <BottomSheetScrollView
        style={{ flex: 1 }}
        nestedScrollEnabled
        contentContainerStyle={{ padding: 14, gap: 8 }}
      >
        {filteredRows.map(row => {
          const badge = STATUS_COLORS[row.effectiveStatus];
          const dateStr = row.testedAt ? new Date(row.testedAt).toLocaleDateString() : 'Not tested';
          const sourceLabel =
            row.evidenceSource === 'direct_test'
              ? 'Tested'
              : row.evidenceSource === 'user_reported'
                ? 'User reported'
                : row.evidenceSource === 'official_provider_doc'
                  ? 'Provider doc'
                  : 'Not tested';

          return (
            <View key={row.category.id} style={styles.rowCard}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.catName}>{row.category.label}</Text>
                <Text style={styles.metaText}>
                  Model: {row.modelStatus} · Provider: {row.providerStatus} · {sourceLabel} ({dateStr})
                  {row.isStale ? ' · Stale' : ''}
                </Text>
                {row.notes ? (
                  <Text style={styles.noteText} numberOfLines={2}>
                    {row.notes}
                  </Text>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity
                  onLongPress={() => handleCycleManual(row.category.id, row.effectiveStatus)}
                  delayLongPress={350}
                  accessibilityHint="Long press to manually override status"
                  style={[styles.statusBadge, { backgroundColor: badge.bg }]}
                >
                  <Text style={[styles.statusText, { color: badge.text }]}>{badge.label}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleRunTests('single', [row.category.id])}
                  disabled={running}
                  style={styles.retestBtn}
                >
                  <RotateCcw size={13} color="#9ca3af" />
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </BottomSheetScrollView>

      {/* Opt-In Consent + Run Buttons */}
      <View style={[styles.footer, { paddingBottom: Math.max(16, insets.bottom + 12) }]}>
        <TouchableOpacity
          onPress={() => setConsentChecked(v => !v)}
          style={styles.consentRow}
          activeOpacity={0.8}
        >
          <View
            style={[
              styles.checkbox,
              consentChecked && { backgroundColor: palette.accent, borderColor: palette.accent },
            ]}
          >
            {consentChecked && <Text style={{ color: '#000', fontSize: 10, fontWeight: '900' }}>✓</Text>}
          </View>
          <Text style={styles.consentText}>{CAPABILITY_TEST_CONSENT_NOTICE}</Text>
        </TouchableOpacity>

        {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
        {noticeText ? <Text style={[styles.errorText, { color: palette.accent }]}>{noticeText}</Text> : null}

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <TouchableOpacity
            onPress={() => handleRunTests('quick')}
            disabled={running}
            style={[styles.runBtn, { backgroundColor: palette.accent }]}
          >
            {running ? (
              <ActivityIndicator size="small" color="#000" />
            ) : (
              <>
                <Play size={13} color="#000" style={{ marginRight: 5 }} />
                <Text style={styles.runBtnText}>Quick Test (5)</Text>
              </>
            )}
          </TouchableOpacity>
          {running ? (
            <TouchableOpacity
              onPress={handleCancelRun}
              style={[styles.runBtn, { backgroundColor: 'rgba(239, 68, 68, 0.16)', borderWidth: 1, borderColor: '#f87171' }]}
            >
              <Text style={[styles.runBtnText, { color: '#f87171' }]}>
                {progressText ? `Cancel (${progressText})` : 'Cancel Test'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => handleRunTests('full')}
              style={[styles.runBtn, { backgroundColor: contrast.surfaceSubtle, borderWidth: 1, borderColor: contrast.borderSubtle }]}
            >
              <Text style={[styles.runBtnText, { color: contrast.textPrimary }]}>Full Test (22)</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </BottomSheetModal>
  );
};

const createStyles = (palette: ThemePalette, skin: UiSkinTokens) => {
  const c = getThemeContrastColors(palette);
  return StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
  },
  title: { fontSize: 15, fontWeight: '700', color: c.textPrimary },
  subtitle: { fontSize: 11, color: c.textSecondary, marginTop: 2 },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.borderSubtle,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    ...getPillSurfaceStyle(palette, skin),
  },
  filterText: { fontSize: 11, color: c.textPrimary, fontWeight: '600' },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    ...getCardSurfaceStyle(palette, skin),
    backgroundColor: c.surfaceSubtle,
  },
  catName: { fontSize: 13, fontWeight: '700', color: c.textPrimary },
  metaText: { fontSize: 10.5, color: c.textSecondary, marginTop: 3 },
  noteText: { color: c.textSecondary, fontSize: 10.5, fontStyle: 'italic', marginTop: 3 },
  hintBar: {
    fontSize: 10.5,
    color: c.textSecondary,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 2,
  },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: skin.pillRadius },
  statusText: { fontSize: 11, fontWeight: '700' },
  retestBtn: {
    padding: 6,
    ...getButtonSurfaceStyle(palette, skin),
  },
  footer: {
    padding: 14,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
    borderTopWidth: 1,
    borderTopColor: c.borderSubtle,
  },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#6b7280',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  consentText: { flex: 1, fontSize: 10.5, color: c.textMuted, lineHeight: 14 },
  errorText: { color: '#f87171', fontSize: 11, marginTop: 6 },
  runBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: skin.buttonRadius,
  },
  runBtnText: { fontSize: 12.5, fontWeight: '700', color: c.onAccent },
  });
};
