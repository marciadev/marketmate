import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import { useHousehold } from '../household/HouseholdContext';
import { colors } from '../../theme/colors';
import { ScanReceiptModal } from './ScanReceiptModal';

interface PurchaseItemRow {
  id: string;
  product_name_snapshot: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  currency: string;
}

interface PurchaseRow {
  id: string;
  purchased_at: string;
  total_amount: number;
  currency: string;
  notes: string | null;
  supermarkets: { name: string } | null;
  supermarket_branches: { name: string } | null;
  purchase_items: PurchaseItemRow[];
}

function formatMoney(value: number) {
  return `$${Number(value).toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso: string) {
  const date = new Date(iso);
  return date.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function PurchasesScreen() {
  const { household } = useHousehold();
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [showScanModal, setShowScanModal] = useState(false);
  const [supermarkets, setSupermarkets] = useState<
    { id: string; name: string; supermarket_branches: { id: string; name: string }[] }[]
  >([]);

  const loadPurchases = useCallback(async () => {
    if (!household) return;

    const { data, error } = await supabase
      .from('purchases')
      .select(
        `id, purchased_at, total_amount, currency, notes,
         supermarkets ( name ),
         supermarket_branches ( name ),
         purchase_items ( id, product_name_snapshot, quantity, unit_price, subtotal, currency )`
      )
      .eq('household_id', household.id)
      .order('purchased_at', { ascending: false });

    if (error) {
      Alert.alert('Error cargando compras', error.message);
    } else {
      setPurchases((data as unknown as PurchaseRow[]) ?? []);
    }
    setLoading(false);
  }, [household]);

  useEffect(() => {
    loadPurchases();
    if (!household) return;
    supabase
      .from('supermarkets')
      .select('id, name, supermarket_branches ( id, name )')
      .eq('household_id', household.id)
      .order('name', { ascending: true })
      .then(({ data }) => {
        setSupermarkets(
          (data as unknown as {
            id: string;
            name: string;
            supermarket_branches: { id: string; name: string }[];
          }[]) ?? []
        );
      });
  }, [loadPurchases, household]);

  const totalAccumulated = purchases.reduce(
    (sum, p) => sum + Number(p.total_amount),
    0
  );

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <View>
          <Text style={styles.title}>Gastos</Text>
          <Text style={styles.subtitle}>
            {purchases.length} {purchases.length === 1 ? 'compra' : 'compras'} registradas
          </Text>
        </View>
        <Pressable
          style={{
            backgroundColor: colors.primaryLight,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 10,
          }}
          onPress={() => setShowScanModal(true)}
        >
          <Text style={{ color: colors.primaryDark, fontWeight: '600', fontSize: 13 }}>
            + Escanear ticket
          </Text>
        </Pressable>
      </View>

      <View style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>Total registrado</Text>
        <Text style={styles.summaryValue}>{formatMoney(totalAccumulated)}</Text>
      </View>

      <FlatList
        data={purchases}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Todavía no hay compras registradas</Text>
            <Text style={styles.emptySub}>
              Marcá productos como comprados en la pestaña Listas y tocá “Finalizar compra”.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const isExpanded = expandedId === item.id;
          const place = item.supermarkets?.name ?? 'Sin supermercado';
          const branch = item.supermarket_branches?.name;

          return (
            <Pressable
              style={styles.card}
              onPress={() => setExpandedId(isExpanded ? null : item.id)}
            >
              <View style={styles.cardHeader}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.placeName}>
                    {place}
                    {branch ? ` · ${branch}` : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {formatDate(item.purchased_at)} · {item.purchase_items.length}{' '}
                    {item.purchase_items.length === 1 ? 'producto' : 'productos'}
                  </Text>
                </View>
                <Text style={styles.totalText}>{formatMoney(item.total_amount)}</Text>
              </View>

              {item.notes ? <Text style={styles.notes}>{item.notes}</Text> : null}

              {isExpanded && (
                <View style={styles.detailBox}>
                  {item.purchase_items.map((pi) => (
                    <View key={pi.id} style={styles.detailRow}>
                      <Text style={styles.detailName}>
                        {pi.quantity}× {pi.product_name_snapshot}
                      </Text>
                      <Text style={styles.detailPrice}>{formatMoney(pi.subtotal)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </Pressable>
          );
        }}
      />
      <ScanReceiptModal
        visible={showScanModal}
        supermarkets={supermarkets}
        onClose={() => setShowScanModal(false)}
        onSaved={loadPurchases}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textSecondary },
  summaryCard: {
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: colors.primary,
    borderRadius: 16,
    padding: 18,
    gap: 4,
  },
  summaryLabel: { fontSize: 13, color: colors.primaryLight, fontWeight: '600' },
  summaryValue: { fontSize: 28, fontWeight: '700', color: '#FFFFFF' },
  listContent: { padding: 16, paddingTop: 6, gap: 10 },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  emptySub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeName: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.textSecondary },
  totalText: { fontSize: 16, fontWeight: '700', color: colors.primaryDark },
  notes: { fontSize: 13, color: colors.textSecondary, fontStyle: 'italic' },
  detailBox: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailName: { fontSize: 13, color: colors.text },
  detailPrice: { fontSize: 13, fontWeight: '600', color: colors.text },
});