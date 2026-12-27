import { t } from '@kapda/catalog';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSizes, radii } from '@/theme';

/** Stands in for a screen that a later phase 7 task fills in. */
export function Placeholder({ title }: { title: string }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.hint}>{t('mobile.comingSoon')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16, justifyContent: 'center' },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 20,
    gap: 8,
  },
  title: { color: colors.ink, fontSize: fontSizes.lg, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: fontSizes.sm },
});
