import { t } from '@kapda/catalog';
import { maskPhone } from '@kapda/ui/otp';
import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { auth, useSession } from '@/lib/session';
import { colors, fontSizes, radii, tapTarget } from '@/theme';

/** Account tab: a sign-in prompt for guests; name, masked number and sign-out when signed in. */
export default function AccountScreen() {
  const session = useSession();
  const [busy, setBusy] = useState(false);

  if (session.status === 'unknown') {
    return (
      <View style={styles.centre}>
        <ActivityIndicator color={colors.coral} />
      </View>
    );
  }

  if (session.status === 'guest' || !session.user) {
    return (
      <View style={styles.screen}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('account.title')}</Text>
          <Text style={styles.hint}>{t('account.signInHint')}</Text>
          <Link href="/login" asChild>
            <Pressable testID="sign-in" accessibilityRole="button" style={styles.primary}>
              <Text style={styles.primaryText}>{t('account.signIn')}</Text>
            </Pressable>
          </Link>
        </View>
      </View>
    );
  }

  const { user } = session;
  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        {user.name ? <Text style={styles.title}>{user.name}</Text> : null}
        <Text testID="signed-in-as" style={styles.hint}>
          {t('account.signedInAs', { phone: user.phone ? maskPhone(user.phone) : '' })}
        </Text>
      </View>
      <Pressable
        testID="sign-out"
        accessibilityRole="button"
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await auth.logout();
          } finally {
            setBusy(false);
          }
        }}
        style={({ pressed }) => [styles.secondary, (pressed || busy) && styles.dim]}
      >
        <Text style={styles.secondaryText}>{t('account.signOut')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radii.card,
    padding: 16,
    gap: 8,
  },
  title: { color: colors.ink, fontSize: fontSizes.lg, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: fontSizes.sm },
  primary: {
    marginTop: 8,
    minHeight: tapTarget + 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.coral,
  },
  primaryText: { color: colors.white, fontSize: fontSizes.base, fontWeight: '700' },
  secondary: {
    minHeight: tapTarget + 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  secondaryText: { color: colors.ink, fontSize: fontSizes.base, fontWeight: '700' },
  dim: { opacity: 0.6 },
});
