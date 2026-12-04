import { Alert, Platform } from 'react-native';

export interface ThemedAlertRequest {
  mode: 'confirm' | 'notice';
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  resolve: (confirmed: boolean) => void;
}

type ThemedAlertHandler = (req: ThemedAlertRequest) => void;

let registeredHandler: ThemedAlertHandler | null = null;

export function registerThemedAlertHandler(handler: ThemedAlertHandler | null): void {
  registeredHandler = handler;
}

/**
 * Cross-platform destructive/confirmation prompt that renders via ThemedAlertHost
 * when mounted, falling back to OS Alert / browser confirm otherwise.
 */
export function confirmAction(
  title: string,
  message: string,
  confirmLabel = 'Confirm'
): Promise<boolean> {
  const destructive = /\b(delete|remove|clear|reset|wipe|erase|purge)\b/i.test(
    `${title} ${confirmLabel}`
  );

  if (registeredHandler) {
    return new Promise<boolean>(resolve => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      registeredHandler?.({
        mode: 'confirm',
        title,
        message,
        confirmLabel,
        cancelLabel: 'Cancel',
        destructive,
        resolve: finish,
      });
    });
  }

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
 * Cross-platform alert dialog replacing browser-only `alert(...)` and plain OS `Alert.alert`.
 */
export function showNoticeAlert(title: string, message: string): void {
  if (registeredHandler) {
    registeredHandler({
      mode: 'notice',
      title,
      message,
      confirmLabel: 'OK',
      resolve: () => {},
    });
    return;
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(message ? `${title}: ${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
