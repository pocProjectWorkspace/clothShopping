import { t } from '@kapda/catalog';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { colors } from '@/theme';

/** Root navigator: the tab shell, with the bag as a screen pushed on top of it. */
export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: colors.ink,
          headerStyle: { backgroundColor: colors.cream },
          headerTitleStyle: { fontWeight: '800' },
          contentStyle: { backgroundColor: colors.cream },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="bag" options={{ title: t('bag.title') }} />
        <Stack.Screen name="login" options={{ title: t('login.title'), presentation: 'modal' }} />
      </Stack>
    </>
  );
}
