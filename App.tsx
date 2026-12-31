import React from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from './src/features/auth/AuthContext';
import { AuthScreen } from './src/features/auth/AuthScreen';
import { HouseholdProvider, useHousehold } from './src/features/household/HouseholdContext';
import { HouseholdOnboardingScreen } from './src/features/household/HouseholdOnboardingScreen';
import { MainTabs } from './src/navigation/MainTabs';
import { colors } from './src/theme/colors';

function Root() {
  const { user, loading: authLoading } = useAuth();
  const { household, loading: hhLoading } = useHousehold();

  if (authLoading || (user && hhLoading)) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (!user) return <AuthScreen />;
  if (!household) return <HouseholdOnboardingScreen />;

  return <MainTabs />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <HouseholdProvider>
          <StatusBar style="dark" />
          <Root />
        </HouseholdProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
});