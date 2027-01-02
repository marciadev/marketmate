import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'marketmate:cache:';

export async function saveCache<T>(key: string, data: T): Promise<void> {
  try {
    await AsyncStorage.setItem(`${PREFIX}${key}`, JSON.stringify(data));
  } catch {
    // Si falla el almacenamiento local, no interrumpimos el flujo de la app
  }
}

export async function loadCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`${PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}