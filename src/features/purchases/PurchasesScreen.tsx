import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  Modal,
  TextInput,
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

  const [editTarget, setEditTarget] = useState<PurchaseRow | null>(null);
  const [editTotal, setEditTotal] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [showScanModal, setShowScanModal] = useState(false);
  const [supermarkets, setSupermarkets] = useState<
    { id: string; name: string; supermarket_branches: { id: string; name: string }[] }[]
  >([]);

  const [periodFilter, setPeriodFilter] = useState<'month' | 'all'>('month');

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

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const prevMonthDate = new Date(currentYear, currentMonth - 1, 1);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();

  const currentMonthPurchases = purchases.filter((p) => {
    const d = new Date(p.purchased_at);
    return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
  });

  const prevMonthPurchases = purchases.filter((p) => {
    const d = new Date(p.purchased_at);
    return d.getFullYear() === prevYear && d.getMonth() === prevMonth;
  });

  const currentMonthTotal = currentMonthPurchases.reduce(
    (sum, p) => sum + Number(p.total_amount),
    0
  );

  const prevMonthTotal = prevMonthPurchases.reduce(
    (sum, p) => sum + Number(p.total_amount),
    0
  );

  const totalAccumulated = purchases.reduce(
    (sum, p) => sum + Number(p.total_amount),
    0
  );

  const diffVsPrev = currentMonthTotal - prevMonthTotal;
  const monthLabel = now.toLocaleDateString('es-AR', { month: 'long' });

  const visiblePurchases =
    periodFilter === 'month' ? currentMonthPurchases : purchases;

  function openEditModal(purchase: PurchaseRow) {
    setEditTarget(purchase);
    setEditTotal(String(purchase.total_amount));
    setEditNotes(purchase.notes ?? '');
  }

  async function handleSaveEdit() {
    if (!editTarget) return;
    const parsed = Number(editTotal.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed < 0) {
      Alert.alert('Monto inválido', 'Ingresá un número válido mayor o igual a 0.');
      return;
    }

    setSavingEdit(true);
    const { error } = await supabase
      .from('purchases')
      .update({
        total_amount: Number(parsed.toFixed(2)),
        notes: editNotes.trim() || null,
      })
      .eq('id', editTarget.id);

    setSavingEdit(false);

    if (error) {
      Alert.alert('Error al actualizar', error.message);
      return;
    }

    setEditTarget(null);
    loadPurchases();
  }

  function handleDeletePurchase(purchase: PurchaseRow) {
    Alert.alert(
      'Eliminar compra',
      `¿Seguro que querés eliminar la compra por ${formatMoney(purchase.total_amount)}? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase
              .from('purchases')
              .delete()
              .eq('id', purchase.id);

            if (error) {
              Alert.alert('Error al eliminar', error.message);
              return;
            }
            setExpandedId(null);
            loadPurchases();
          },
        },
      ]
    );
  }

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
        <Text style={styles.summaryLabel}>
          Gastado en {monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}
        </Text>
        <Text style={styles.summaryValue}>{formatMoney(currentMonthTotal)}</Text>
        <Text style={styles.summaryMeta}>
          {prevMonthTotal > 0
            ? `${diffVsPrev >= 0 ? '+' : '−'}${formatMoney(Math.abs(diffVsPrev))} vs. mes anterior (${formatMoney(prevMonthTotal)})`
            : `Sin compras el mes anterior · Histórico: ${formatMoney(totalAccumulated)}`}
        </Text>
      </View>

      <View style={styles.filterRow}>
        <Pressable
          style={[styles.filterChip, periodFilter === 'month' && styles.filterChipActive]}
          onPress={() => setPeriodFilter('month')}
        >
          <Text
            style={[
              styles.filterChipText,
              periodFilter === 'month' && styles.filterChipTextActive,
            ]}
          >
            Este mes ({currentMonthPurchases.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.filterChip, periodFilter === 'all' && styles.filterChipActive]}
          onPress={() => setPeriodFilter('all')}
        >
          <Text
            style={[
              styles.filterChipText,
              periodFilter === 'all' && styles.filterChipTextActive,
            ]}
          >
            Todas ({purchases.length})
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={visiblePurchases}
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
                  <View style={styles.actionRow}>
                    <Pressable
                      style={styles.editBtn}
                      onPress={() => openEditModal(item)}
                    >
                      <Text style={styles.editBtnText}>Editar</Text>
                    </Pressable>
                    <Pressable
                      style={styles.deleteBtn}
                      onPress={() => handleDeletePurchase(item)}
                    >
                      <Text style={styles.deleteBtnText}>Eliminar</Text>
                    </Pressable>
                  </View>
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
      <Modal visible={editTarget !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Editar compra</Text>

            <Text style={styles.label}>Total (ARS)</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={editTotal}
              onChangeText={setEditTotal}
            />

            <Text style={styles.label}>Notas</Text>
            <TextInput
              style={styles.input}
              placeholder="Opcional"
              placeholderTextColor={colors.textSecondary}
              value={editNotes}
              onChangeText={setEditNotes}
            />

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setEditTarget(null)}
                disabled={savingEdit}
              >
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={styles.confirmBtn}
                onPress={handleSaveEdit}
                disabled={savingEdit}
              >
                <Text style={styles.confirmText}>
                  {savingEdit ? 'Guardando...' : 'Guardar'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  editBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  editBtnText: { color: colors.primaryDark, fontSize: 12, fontWeight: '600' },
  deleteBtn: {
    borderWidth: 1,
    borderColor: colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  deleteBtnText: { color: colors.danger, fontSize: 12, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 14 },
  cancelText: { color: colors.textSecondary, fontWeight: '600', fontSize: 14 },
  confirmBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  confirmText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  summaryMeta: {
    fontSize: 12,
    color: colors.primaryLight,
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
});