import { Alert, Platform } from 'react-native';

/**
 * Cross-platform destructive/confirmation prompt that works on Web, Android, and iOS
 * (avoids browser-only `confirm()` which throws ReferenceError on native Hermes/JSC).
 */
export function confirmAction(
  title: string,
  message: string,
  confirmLabel = 'Confirm'
): Promise<boolean> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return Promise.resolve(window.confirm(message));
  }

  return new Promise<boolean>(resolve => {
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => finish(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => finish(true) },
      ],
      { cancelable: true, onDismiss: () => finish(false) }
    );
  });
}

/**
 * Cross-platform alert dialog replacing browser-only `alert(...)`.
 */
export function showNoticeAlert(title: string, message: string): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(message ? `${title}: ${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
