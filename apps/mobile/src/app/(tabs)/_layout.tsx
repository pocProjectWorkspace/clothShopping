import { t } from '@kapda/catalog';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { BagButton } from '@/components/BagButton';
import { colors, tapTarget } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const icon =
  (focused: IconName, idle: IconName) =>
  ({ color, focused: isFocused }: { color: ColorValue; focused: boolean }) => (
    <Ionicons
      name={isFocused ? focused : idle}
      size={24}
      color={typeof color === 'string' ? color : colors.muted}
    />
  );

/** Home, Categories, Wishlist and Account as bottom tabs; the bag sits in the header (docs/04). */
export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.cream },
        headerTitleStyle: { fontWeight: '800' },
        headerRight: () => <BagButton />,
        sceneStyle: { backgroundColor: colors.cream },
        tabBarActiveTintColor: colors.coral,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.line },
        tabBarLabelStyle: { fontWeight: '700' },
        tabBarItemStyle: { minHeight: tapTarget },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t('nav.home'), tabBarIcon: icon('home', 'home-outline') }}
      />
      <Tabs.Screen
        name="categories"
        options={{ title: t('nav.categories'), tabBarIcon: icon('grid', 'grid-outline') }}
      />
      <Tabs.Screen
        name="wishlist"
        options={{ title: t('nav.wishlist'), tabBarIcon: icon('heart', 'heart-outline') }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: t('nav.account'), tabBarIcon: icon('person', 'person-outline') }}
      />
    </Tabs>
  );
}
