import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { scheduler } from "./scheduler";
import { storage } from "./storage";

export interface SavedCredentials {
  username: string;
  password: string;
  remember: boolean;
}

const META_KEY = "erp_credentials_meta";
const PASSWORD_KEY = "erp_credentials_password";

export const credentials = {
  async get(): Promise<SavedCredentials | null> {
    const meta = await storage.getItem<{ username: string; remember: boolean } | null>(
      META_KEY,
      null,
    );
    if (!meta || !meta.username) return null;

    let password = "";
    if (meta.remember) {
      if (Platform.OS === "web") {
        password = await storage.getItem<string>(PASSWORD_KEY, "");
      } else {
        try {
          password = (await SecureStore.getItemAsync(PASSWORD_KEY)) ?? "";
        } catch {
          password = "";
        }
      }
    }

    return {
      username: meta.username,
      password,
      remember: meta.remember,
    };
  },

  async save(data: SavedCredentials): Promise<void> {
    await storage.setItem(META_KEY, {
      username: data.username,
      remember: data.remember,
    });

    if (data.remember && data.password) {
      if (Platform.OS === "web") {
        await storage.setItem(PASSWORD_KEY, data.password);
      } else {
        try {
          await SecureStore.setItemAsync(PASSWORD_KEY, data.password);
        } catch {
          // ignore secure store failure
        }
      }
      await scheduler.syncNativeCredentials(data.username, data.password, true);
    } else {
      if (Platform.OS === "web") {
        await storage.removeItem(PASSWORD_KEY);
      } else {
        try {
          await SecureStore.deleteItemAsync(PASSWORD_KEY);
        } catch {
          // ignore
        }
      }
      await scheduler.clearNativeCredentials();
    }
  },

  async remove(): Promise<void> {
    await storage.removeItem(META_KEY);
    if (Platform.OS === "web") {
      await storage.removeItem(PASSWORD_KEY);
    } else {
      try {
        await SecureStore.deleteItemAsync(PASSWORD_KEY);
      } catch {
        // ignore
      }
    }
    await scheduler.clearNativeCredentials();
  },
};
