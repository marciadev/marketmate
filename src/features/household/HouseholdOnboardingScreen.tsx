import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { useHousehold } from './HouseholdContext';
import { colors } from '../../theme/colors';

type Tab = 'create' | 'join';

export function HouseholdOnboardingScreen() {
  const { signOut } = useAuth();
  const { createHousehold, joinHouseholdByCode } = useHousehold();
  const [tab, setTab] = useState<Tab>('create');
  const [householdName, setHouseholdName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleAction() {
    setSubmitting(true);
    const result =
      tab === 'create'
        ? await createHousehold(householdName)
        : await joinHouseholdByCode(inviteCode);

    if (result.error) {
      Alert.alert('No se pudo continuar', result.error);
    }
    setSubmitting(false);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.title}>Configurá tu hogar</Text>
        <Text style={styles.subtitle}>
          Creá un espacio compartido o unite con un código de invitación.
        </Text>

        <View style={styles.tabs}>
          <Pressable
            style={[styles.tab, tab === 'create' && styles.tabActive]}
            onPress={() => setTab('create')}
          >
            <Text style={[styles.tabText, tab === 'create' && styles.tabTextActive]}>
              Crear hogar
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tab, tab === 'join' && styles.tabActive]}
            onPress={() => setTab('join')}
          >
            <Text style={[styles.tabText, tab === 'join' && styles.tabTextActive]}>
              Tengo código
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          {tab === 'create' ? (
            <>
              <Text style={styles.label}>Nombre del hogar</Text>
              <TextInput
                style={styles.input}
                placeholder="Ej: Casa Marcia"
                placeholderTextColor={colors.textSecondary}
                value={householdName}
                onChangeText={setHouseholdName}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>Código de invitación</Text>
              <TextInput
                style={[styles.input, styles.codeInput]}
                placeholder="EJ: A7K9P2"
                placeholderTextColor={colors.textSecondary}
                value={inviteCode}
                onChangeText={setInviteCode}
                autoCapitalize="characters"
                maxLength={8}
              />
            </>
          )}

          <Pressable
            style={[styles.button, submitting && styles.buttonDisabled]}
            onPress={handleAction}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>
                {tab === 'create' ? 'Crear hogar' : 'Unirme al hogar'}
              </Text>
            )}
          </Pressable>
        </View>

        <Pressable style={styles.logout} onPress={signOut}>
          <Text style={styles.logoutText}>Cerrar sesión</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, gap: 16 },
  title: { fontSize: 28, fontWeight: '700', color: colors.primary },
  subtitle: { fontSize: 15, color: colors.textSecondary, lineHeight: 22 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.border,
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  tabActive: { backgroundColor: colors.surface },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  tabTextActive: { color: colors.primaryDark },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  codeInput: { letterSpacing: 3, textAlign: 'center', fontWeight: '700' },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  logout: { alignItems: 'center', paddingVertical: 8 },
  logoutText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
});