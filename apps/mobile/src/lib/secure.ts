import * as SecureStore from 'expo-secure-store';

/** The device's encrypted key-value store, behind an interface so logic can be tested without it. */
export interface SecureBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** expo-secure-store: Keychain on iOS, Keystore-encrypted preferences on Android. Never AsyncStorage. */
export const deviceSecureStore: SecureBackend = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
};
