import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useHousehold } from '../household/HouseholdContext';
import { colors } from '../../theme/colors';
import { formatMoney } from '../../utils/pricing';

interface HomeScreenProps {
  onGoToLists: () => void;
}

export function HomeScreen({ onGoToLists }: HomeScreenProps) {
  const { user, signOut } = useAuth();
  const { household, role, generateInviteCode } = useHousehold();
  const [pendingCount, setPendingCount] = useState(0);
  const [lastCode, setLastCode] = useState<string | null>(null);

  const [monthTotal, setMonthTotal] = useState(0);
  const [lastPurchaseText, setLastPurchaseText] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!household) return;

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [{ count }, { data: monthPurchases }, { data: lastPurchase }] =
      await Promise.all([
        supabase
          .from('shopping_list_items')
          .select('id', { count: 'exact', head: true })
          .eq('household_id', household.id)
          .eq('is_checked', false),
        supabase
          .from('purchases')
          .select('total_amount')
          .eq('household_id', household.id)
          .gte('purchased_at', startOfMonth.toISOString()),
        supabase
          .from('purchases')
          .select('total_amount, supermarkets ( name )')
          .eq('household_id', household.id)
          .order('purchased_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

    setPendingCount(count ?? 0);

    const sum = (monthPurchases ?? []).reduce(
      (acc, row) => acc + Number(row.total_amount),
      0
    );
    setMonthTotal(sum);

    if (lastPurchase) {
      const storeName =
        (lastPurchase as unknown as { supermarkets: { name: string } | null })
          .supermarkets?.name ?? 'Supermercado';
      setLastPurchaseText(
        `${storeName} · ${formatMoney(Number(lastPurchase.total_amount))}`
      );
    } else {
      setLastPurchaseText(null);
    }
  }, [household]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  async function handleInvite() {
    const { code, error } = await generateInviteCode();
    if (error) {
      Alert.alert('Error', error);
      return;
    }
    setLastCode(code);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.greeting}>MarketMate</Text>
        <Text style={styles.household}>{household?.name}</Text>

        <View style={styles.heroCard}>
          <Text style={styles.heroLabel}>Lista del hogar · Compartida</Text>
          <Text style={styles.heroValue}>{pendingCount} productos pendientes</Text>
          <Pressable style={styles.primaryBtn} onPress={onGoToLists}>
            <Text style={styles.primaryBtnText}>Ver lista de compras</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Gastos del mes</Text>
          <Text style={styles.monthTotal}>{formatMoney(monthTotal)}</Text>
          <Text style={styles.cardSub}>
            {lastPurchaseText
              ? `Última compra: ${lastPurchaseText}`
              : 'Todavía no registraste compras.'}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Integrantes</Text>
          <Text style={styles.cardSub}>
            {user?.email} · Rol: {role}
          </Text>
          <Pressable style={styles.secondaryBtn} onPress={handleInvite}>
            <Text style={styles.secondaryBtnText}>Generar código de invitación</Text>
          </Pressable>

          {lastCode && (
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>Vence en 48 h:</Text>
              <Text style={styles.codeValue}>{lastCode}</Text>
            </View>
          )}
        </View>

        <Pressable style={styles.logoutBtn} onPress={signOut}>
          <Text style={styles.logoutText}>Cerrar sesión</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, paddingHorizontal: 16, paddingTop: 16, gap: 14 },
  greeting: { fontSize: 13, fontWeight: '700', color: colors.primary, letterSpacing: 1 },
  household: { fontSize: 28, fontWeight: '700', color: colors.text },
  heroCard: {
    backgroundColor: colors.primary,
    borderRadius: 18,
    padding: 20,
    gap: 10,
  },
  heroLabel: { fontSize: 13, color: colors.primaryLight, fontWeight: '600' },
  heroValue: { fontSize: 24, fontWeight: '700', color: '#FFFFFF' },
  primaryBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: colors.primaryDark, fontWeight: '700', fontSize: 15 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardSub: { fontSize: 13, color: colors.textSecondary },
  secondaryBtn: {
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: colors.primaryDark, fontWeight: '600', fontSize: 14 },
  codeBox: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  codeLabel: { fontSize: 12, color: colors.textSecondary },
  codeValue: { fontSize: 24, fontWeight: '700', letterSpacing: 4, color: colors.primaryDark },
  logoutBtn: { alignItems: 'center', paddingVertical: 12, marginTop: 'auto' },
  logoutText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  monthTotal: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.primaryDark,
  },
});