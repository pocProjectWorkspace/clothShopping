import { t } from '@kapda/catalog';
import { OTP_LENGTH } from '@kapda/ui/otp';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '@/lib/api';
import { market } from '@/lib/market';
import { auth } from '@/lib/session';
import { colors, fontSizes, radii, tapTarget } from '@/theme';

const RESEND_SECONDS = 30;

type Step = { kind: 'phone' } | { kind: 'code'; phone: string };

function messageFor(err: unknown, step: Step['kind']): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return t('login.tooMany');
    if (err.status === 400 || err.status === 401)
      return step === 'phone' ? t('login.invalidPhone') : t('login.wrongCode');
  }
  return t('login.failed');
}

/**
 * Phone OTP sign-in (T7.2). One code field: Android fills it from the SMS (`sms-otp`) and iOS
 * offers the code above the keyboard (`oneTimeCode`); a full code verifies by itself.
 */
export default function LoginScreen() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'phone' });
  const [national, setNational] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const sendCode = async (phone: string) => {
    setBusy(true);
    setError(null);
    try {
      await auth.requestOtp(phone);
      setCode('');
      setResendIn(RESEND_SECONDS);
      setStep({ kind: 'code', phone });
    } catch (err) {
      setError(messageFor(err, 'phone'));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (phone: string, digits: string) => {
    setBusy(true);
    setError(null);
    try {
      await auth.verifyOtp(phone, digits);
      router.back();
    } catch (err) {
      setError(messageFor(err, 'code'));
      setCode('');
      setBusy(false);
    }
  };

  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setCode(digits);
    if (step.kind === 'code' && digits.length === OTP_LENGTH && !busy)
      void verify(step.phone, digits);
  };

  if (step.kind === 'phone') {
    const phone = `${market.dialCode}${national.replace(/\D/g, '')}`;
    return (
      <View style={styles.screen}>
        <Text style={styles.intro}>{t('login.intro')}</Text>
        <Text style={styles.label}>{t('login.phoneLabel')}</Text>
        <View style={styles.field}>
          <Text style={styles.dial}>{market.dialCode}</Text>
          <TextInput
            testID="phone"
            value={national}
            onChangeText={setNational}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            autoFocus
            style={styles.input}
          />
        </View>
        {error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        <Pressable
          testID="send-code"
          accessibilityRole="button"
          disabled={busy || national.trim() === ''}
          onPress={() => void sendCode(phone)}
          style={({ pressed }) => [styles.primary, (pressed || busy) && styles.dim]}
        >
          {busy ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.primaryText}>{t('login.sendCode')}</Text>
          )}
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.intro}>
        {t('login.codeSentTo', {
          phone: `${market.dialCode} ${step.phone.slice(market.dialCode.length)}`,
        })}
      </Text>
      <TextInput
        testID="otp"
        accessibilityLabel={t('login.codeLabel', { n: 1, total: OTP_LENGTH })}
        value={code}
        onChangeText={onCode}
        keyboardType="number-pad"
        autoComplete="sms-otp"
        textContentType="oneTimeCode"
        maxLength={OTP_LENGTH}
        autoFocus
        editable={!busy}
        style={[styles.input, styles.code]}
      />
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <Pressable
        testID="verify"
        accessibilityRole="button"
        disabled={busy || code.length < OTP_LENGTH}
        onPress={() => void verify(step.phone, code)}
        style={({ pressed }) => [
          styles.primary,
          (pressed || busy || code.length < OTP_LENGTH) && styles.dim,
        ]}
      >
        {busy ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <Text style={styles.primaryText}>{t('login.verify')}</Text>
        )}
      </Pressable>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setStep({ kind: 'phone' });
            setError(null);
          }}
          style={styles.link}
        >
          <Text style={styles.linkText}>{t('login.changeNumber')}</Text>
        </Pressable>
        {resendIn > 0 ? (
          <Text style={styles.muted}>{t('login.resendIn', { seconds: resendIn })}</Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void sendCode(step.phone)}
            style={styles.link}
          >
            <Text style={styles.linkText}>{t('login.resend')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  intro: { color: colors.muted, fontSize: fontSizes.sm },
  label: { color: colors.ink, fontSize: fontSizes.sm, fontWeight: '700' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.card,
    backgroundColor: colors.white,
  },
  dial: { color: colors.muted, fontSize: fontSizes.base },
  input: {
    flex: 1,
    minHeight: tapTarget + 4,
    color: colors.ink,
    fontSize: fontSizes.base,
    fontWeight: '600',
  },
  code: {
    flex: 0,
    textAlign: 'center',
    letterSpacing: 8,
    fontSize: fontSizes.xl,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.card,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
  },
  error: { color: colors.coral, fontSize: fontSizes.sm, fontWeight: '600' },
  primary: {
    minHeight: tapTarget + 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.coral,
  },
  dim: { opacity: 0.6 },
  primaryText: { color: colors.white, fontSize: fontSizes.base, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { minHeight: tapTarget, justifyContent: 'center' },
  linkText: { color: colors.coral, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: fontSizes.sm },
});
