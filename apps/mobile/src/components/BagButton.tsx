import { t } from '@kapda/catalog';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { colors, tapTarget } from '@/theme';

/** Header button that opens the bag from any tab. */
export function BagButton() {
  return (
    <Link href="/bag" asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={t('nav.bag')} style={styles.tap}>
        <Ionicons name="bag-handle-outline" size={24} color={colors.ink} />
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  tap: {
    minWidth: tapTarget,
    minHeight: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
});
