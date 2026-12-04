import { Platform } from 'react-native';

export type MediaFolder = 'avatars' | 'wallpapers' | 'personas';
export type ImageUploadPreset = 'compact' | 'balanced' | 'high';

export const IMAGE_UPLOAD_PRESETS: Record<
  ImageUploadPreset,
  { avatarMaxDim: number; wallpaperMaxDim: number; compress: number; label: string }
> = {
  compact: { avatarMaxDim: 512, wallpaperMaxDim: 1080, compress: 0.72, label: 'Compact' },
  balanced: { avatarMaxDim: 720, wallpaperMaxDim: 1440, compress: 0.82, label: 'Balanced' },
  high: { avatarMaxDim: 1080, wallpaperMaxDim: 1920, compress: 0.9, label: 'High' },
};

const MEDIA_FOLDERS: MediaFolder[] = ['avatars', 'wallpapers', 'personas'];

let cachedFs: typeof import('expo-file-system/legacy') | null = null;
let cachedManipulator: typeof import('expo-image-manipulator') | null = null;

async function getFileSystem(): Promise<typeof import('expo-file-system/legacy') | null> {
  if (cachedFs) return cachedFs;
  try {
    cachedFs = await import('expo-file-system/legacy');
    return cachedFs;
  } catch {
    return null;
  }
}

async function getImageManipulator(): Promise<typeof import('expo-image-manipulator') | null> {
  if (cachedManipulator) return cachedManipulator;
  try {
    cachedManipulator = await import('expo-image-manipulator');
    return cachedManipulator;
  } catch {
    return null;
  }
}

function getExtensionFromAsset(mimeType?: string | null, uri?: string): string {
  if (mimeType) {
    const mimePart = mimeType.split('/')[1]?.toLowerCase();
    if (mimePart) {
      if (mimePart === 'jpeg') return 'jpg';
      return mimePart.replace(/[^a-z0-9]/g, '') || 'jpg';
    }
  }
  if (uri) {
    const cleanUri = uri.split('?')[0].split('#')[0];
    const lastDot = cleanUri.lastIndexOf('.');
    if (lastDot >= 0) {
      const ext = cleanUri.slice(lastDot + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
      if (ext && ext.length <= 5) {
        return ext === 'jpeg' ? 'jpg' : ext;
      }
    }
  }
  return 'jpg';
}

function buildUniqueFilename(ext: string): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
}

async function ensureMediaDir(
  FileSystem: typeof import('expo-file-system/legacy'),
  folder: MediaFolder
): Promise<string | null> {
  if (!FileSystem.documentDirectory) return null;
  const dir = `${FileSystem.documentDirectory}nekochat-media/${folder}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  return dir;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Resizes/compresses and persists a picked image to app document storage on native
 * so we never store large base64 data URIs inside Android AsyncStorage (6 MB SQLite cap).
 */
export async function persistPickedImage(
  asset: { uri: string; width?: number; height?: number; base64?: string | null; mimeType?: string | null },
  folder: MediaFolder,
  preset: ImageUploadPreset = 'balanced'
): Promise<string> {
  if (Platform.OS === 'web') {
    return asset.base64
      ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`
      : asset.uri;
  }

  try {
    const FileSystem = await getFileSystem();
    if (!FileSystem) return asset.uri;
    const dir = await ensureMediaDir(FileSystem, folder);
    if (!dir) return asset.uri;

    const cfg = IMAGE_UPLOAD_PRESETS[preset] || IMAGE_UPLOAD_PRESETS.balanced;
    const maxDim = folder === 'wallpapers' ? cfg.wallpaperMaxDim : cfg.avatarMaxDim;

    let tempManipulatedUri: string | null = null;
    try {
      const manipulator = await getImageManipulator();
      if (manipulator?.ImageManipulator?.manipulate) {
        const context = manipulator.ImageManipulator.manipulate(asset.uri);
        if (asset.width && asset.height) {
          if (asset.width >= asset.height && asset.width > maxDim) {
            context.resize({ width: maxDim });
          } else if (asset.height > asset.width && asset.height > maxDim) {
            context.resize({ height: maxDim });
          }
        } else {
          context.resize({ width: maxDim });
        }
        const imageRef = await context.renderAsync();
        const saved = await imageRef.saveAsync({
          format: manipulator.SaveFormat.JPEG,
          compress: cfg.compress,
          base64: false,
        });
        if (saved?.uri) {
          tempManipulatedUri = saved.uri;
        }
      }
    } catch {
      tempManipulatedUri = null;
    }

    if (tempManipulatedUri) {
      const destUri = `${dir}${buildUniqueFilename('jpg')}`;
      await FileSystem.copyAsync({ from: tempManipulatedUri, to: destUri });
      await FileSystem.deleteAsync(tempManipulatedUri, { idempotent: true }).catch(() => {});
      return destUri;
    }

    const ext = getExtensionFromAsset(asset.mimeType, asset.uri);
    const destUri = `${dir}${buildUniqueFilename(ext)}`;
    await FileSystem.copyAsync({ from: asset.uri, to: destUri });
    return destUri;
  } catch {
    return asset.uri;
  }
}

/**
 * Offloads legacy `data:image/...;base64,...` strings into local files on native.
 */
export async function migrateDataUriToFile(
  uri: string | undefined,
  folder: MediaFolder
): Promise<string | undefined> {
  if (!uri || Platform.OS === 'web' || !uri.startsWith('data:image/')) {
    return uri;
  }

  const match = uri.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([\s\S]+)$/);
  if (!match) return uri;

  try {
    const FileSystem = await getFileSystem();
    if (!FileSystem) return uri;
    const dir = await ensureMediaDir(FileSystem, folder);
    if (!dir) return uri;
    const rawExt = match[1].toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const base64Body = match[2];
    const destUri = `${dir}${buildUniqueFilename(ext)}`;
    await FileSystem.writeAsStringAsync(destUri, base64Body, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return destUri;
  } catch {
    return uri;
  }
}

export async function getLocalMediaStats(): Promise<{ fileCount: number; totalBytes: number }> {
  if (Platform.OS === 'web') return { fileCount: 0, totalBytes: 0 };
  const FileSystem = await getFileSystem();
  if (!FileSystem?.documentDirectory) return { fileCount: 0, totalBytes: 0 };

  let fileCount = 0;
  let totalBytes = 0;

  for (const folder of MEDIA_FOLDERS) {
    const dir = `${FileSystem.documentDirectory}nekochat-media/${folder}/`;
    try {
      const files = await FileSystem.readDirectoryAsync(dir);
      for (const fileName of files) {
        const info = await FileSystem.getInfoAsync(`${dir}${fileName}`);
        if (info.exists && !info.isDirectory) {
          fileCount += 1;
          totalBytes += typeof info.size === 'number' ? info.size : 0;
        }
      }
    } catch {
      // Folder may not exist yet
    }
  }

  return { fileCount, totalBytes };
}

function isUriReferenced(fileUri: string, folder: MediaFolder, fileName: string, referencedUris: Set<string>): boolean {
  if (referencedUris.has(fileUri)) return true;
  let decodedFileUri = fileUri;
  try {
    decodedFileUri = decodeURI(fileUri);
  } catch { }
  if (referencedUris.has(decodedFileUri)) return true;
  const suffix = `nekochat-media/${folder}/${fileName}`;
  for (const ref of referencedUris) {
    if (ref.endsWith(suffix)) return true;
    try {
      if (decodeURI(ref).endsWith(suffix)) return true;
    } catch { }
  }
  return false;
}

export async function cleanupUnusedLocalMedia(
  referencedUris: Set<string>
): Promise<{ deletedCount: number; freedBytes: number }> {
  if (Platform.OS === 'web') return { deletedCount: 0, freedBytes: 0 };
  const FileSystem = await getFileSystem();
  if (!FileSystem?.documentDirectory) return { deletedCount: 0, freedBytes: 0 };

  let deletedCount = 0;
  let freedBytes = 0;

  for (const folder of MEDIA_FOLDERS) {
    const dir = `${FileSystem.documentDirectory}nekochat-media/${folder}/`;
    try {
      const files = await FileSystem.readDirectoryAsync(dir);
      for (const fileName of files) {
        const fileUri = `${dir}${fileName}`;
        if (isUriReferenced(fileUri, folder, fileName, referencedUris)) continue;
        const info = await FileSystem.getInfoAsync(fileUri);
        const size = info.exists && typeof info.size === 'number' ? info.size : 0;
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        deletedCount += 1;
        freedBytes += size;
      }
    } catch {
      // Folder may not exist yet
    }
  }

  return { deletedCount, freedBytes };
}
