import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from './src/features/auth/AuthContext';
import { AuthScreen } from './src/features/auth/AuthScreen';
import { HouseholdProvider, useHousehold } from './src/features/household/HouseholdContext';
import { HouseholdOnboardingScreen } from './src/features/household/HouseholdOnboardingScreen';
import { colors } from './src/theme/colors';

function Root() {
  const { user, loading: authLoading, signOut } = useAuth();
  const { household, role, loading: hhLoading, generateInviteCode } = useHousehold();
  const [lastCode, setLastCode] = useState<string | null>(null);

  if (authLoading || (user && hhLoading)) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (!user) return <AuthScreen />;
  if (!household) return <HouseholdOnboardingScreen />;

  async function handleGenerateInvite() {
    const { code, error } = await generateInviteCode();
    if (error) {
      Alert.alert('Error', error);
      return;
    }
    setLastCode(code);
  }

  return (
    <SafeAreaView style={styles.centered}>
      <View style={styles.card}>
        <Text style={styles.title}>{household.name}</Text>
        <Text style={styles.subtitle}>
          {user.email} · Rol: {role}
        </Text>

        <Pressable style={styles.inviteButton} onPress={handleGenerateInvite}>
          <Text style={styles.inviteText}>Generar código de invitación</Text>
        </Pressable>

        {lastCode && (
          <View style={styles.codeBox}>
            <Text style={styles.codeLabel}>Compartí este código (vence en 48 h):</Text>
            <Text style={styles.codeValue}>{lastCode}</Text>
          </View>
        )}

        <Pressable style={styles.logoutButton} onPress={signOut}>
          <Text style={styles.logoutText}>Cerrar sesión</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <HouseholdProvider>
        <StatusBar style="dark" />
        <Root />
      </HouseholdProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  title: { fontSize: 24, fontWeight: '700', color: colors.primary },
  subtitle: { fontSize: 14, color: colors.textSecondary },
  inviteButton: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  inviteText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  codeBox: {
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  codeLabel: { fontSize: 12, color: colors.primaryDark },
  codeValue: { fontSize: 24, fontWeight: '700', letterSpacing: 4, color: colors.primaryDark },
  logoutButton: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  logoutText: { color: colors.danger, fontSize: 15, fontWeight: '600' },
});