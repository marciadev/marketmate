import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useHousehold } from '../household/HouseholdContext';
import { colors } from '../../theme/colors';
import { Product, ShoppingList } from '../../types/database';

interface ListItemRow {
  id: string;
  list_id: string;
  product_id: string;
  quantity: number;
  is_checked: boolean;
  added_by: string;
  products: {
    id: string;
    name: string;
    category: string;
    unit_quantity: number;
    base_unit: string;
  } | null;
}

export function ListsScreen() {
  const { user } = useAuth();
  const { household } = useHousehold();

  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [items, setItems] = useState<ListItemRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Modales
  const [showNewList, setShowNewList] = useState(false);
  const [newListName, setNewListName] = useState('');

  const [showAddItem, setShowAddItem] = useState(false);
  const [search, setSearch] = useState('');
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const loadLists = useCallback(async () => {
    if (!household) return;
    const { data, error } = await supabase
      .from('shopping_lists')
      .select('*')
      .eq('household_id', household.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true });

    if (error) {
      Alert.alert('Error cargando listas', error.message);
      return;
    }

    const nextLists = data ?? [];
    setLists(nextLists);
    setActiveListId((prev) =>
      prev && nextLists.some((l) => l.id === prev) ? prev : nextLists[0]?.id ?? null
    );
    setLoading(false);
  }, [household]);

  const loadItems = useCallback(async (listId: string | null) => {
    if (!listId) {
      setItems([]);
      return;
    }

    const { data, error } = await supabase
      .from('shopping_list_items')
      .select('id, list_id, product_id, quantity, is_checked, added_by, products ( id, name, category, unit_quantity, base_unit )')
      .eq('list_id', listId)
      .order('is_checked', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      Alert.alert('Error cargando ítems', error.message);
      return;
    }

    setItems((data as unknown as ListItemRow[]) ?? []);
  }, []);

  const loadCatalog = useCallback(
    async (query: string) => {
      if (!household) return;
      setLoadingCatalog(true);

      let req = supabase
        .from('products')
        .select('*')
        .or(`household_id.is.null,household_id.eq.${household.id}`)
        .order('name', { ascending: true })
        .limit(20);

      if (query.trim()) {
        req = req.ilike('name', `%${query.trim()}%`);
      }

      const { data } = await req;
      setCatalog(data ?? []);
      setLoadingCatalog(false);
    },
    [household]
  );

  useEffect(() => {
    loadLists();
  }, [loadLists]);

  useEffect(() => {
    loadItems(activeListId);
  }, [activeListId, loadItems]);

  // Suscripción en tiempo real para la lista activa
  useEffect(() => {
    if (!activeListId) return;

    const channel = supabase
      .channel(`list-items-${activeListId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shopping_list_items',
          filter: `list_id=eq.${activeListId}`,
        },
        () => {
          loadItems(activeListId);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeListId, loadItems]);

  useEffect(() => {
    if (showAddItem) {
      loadCatalog(search);
    }
  }, [showAddItem, search, loadCatalog]);

  async function handleCreateList() {
    if (!household || !user || !newListName.trim()) return;
    const { data, error } = await supabase
      .from('shopping_lists')
      .insert({
        household_id: household.id,
        name: newListName.trim(),
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      Alert.alert('Error', error.message);
      return;
    }

    setNewListName('');
    setShowNewList(false);
    await loadLists();
    setActiveListId(data.id);
  }

  async function handleAddProduct(productId: string) {
    if (!household || !user || !activeListId) return;

    const existing = items.find((i) => i.product_id === productId && !i.is_checked);
    if (existing) {
      await handleUpdateQuantity(existing, existing.quantity + 1);
      setShowAddItem(false);
      setSearch('');
      return;
    }

    const { error } = await supabase.from('shopping_list_items').insert({
      household_id: household.id,
      list_id: activeListId,
      product_id: productId,
      quantity: 1,
      added_by: user.id,
    });

    if (error) {
      Alert.alert('Error agregando producto', error.message);
      return;
    }

    setShowAddItem(false);
    setSearch('');
    loadItems(activeListId);
  }

  async function handleQuickCreateAndAdd() {
    if (!household || !search.trim()) return;

    const { data: newProduct, error } = await supabase
      .from('products')
      .insert({
        household_id: household.id,
        name: search.trim(),
        category: 'Otros',
        unit_quantity: 1,
        base_unit: 'u',
      })
      .select()
      .single();

    if (error || !newProduct) {
      Alert.alert('Error creando producto', error?.message ?? 'Intentalo de nuevo.');
      return;
    }

    await handleAddProduct(newProduct.id);
  }

  async function handleToggleCheck(item: ListItemRow) {
    const { error } = await supabase
      .from('shopping_list_items')
      .update({ is_checked: !item.is_checked, updated_at: new Date().toISOString() })
      .eq('id', item.id);

    if (error) {
      Alert.alert('Error', error.message);
      return;
    }
    loadItems(activeListId);
  }

  async function handleUpdateQuantity(item: ListItemRow, nextQty: number) {
    if (nextQty <= 0) {
      handleDeleteItem(item.id);
      return;
    }

    const { error } = await supabase
      .from('shopping_list_items')
      .update({ quantity: nextQty, updated_at: new Date().toISOString() })
      .eq('id', item.id);

    if (error) {
      Alert.alert('Error', error.message);
      return;
    }
    loadItems(activeListId);
  }

  async function handleDeleteItem(itemId: string) {
    const { error } = await supabase.from('shopping_list_items').delete().eq('id', itemId);
    if (error) {
      Alert.alert('Error', error.message);
      return;
    }
    loadItems(activeListId);
  }

  const pendingCount = items.filter((i) => !i.is_checked).length;
  const checkedCount = items.filter((i) => i.is_checked).length;

  if (loading) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Listas</Text>
          <Text style={styles.subtitle}>
            {pendingCount} pendientes · {checkedCount} comprados
          </Text>
        </View>
        <Pressable style={styles.newListBtn} onPress={() => setShowNewList(true)}>
          <Text style={styles.newListBtnText}>+ Lista</Text>
        </Pressable>
      </View>

      {/* Selector horizontal de listas */}
      <View style={styles.tabsRow}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={lists}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
          renderItem={({ item }) => {
            const active = item.id === activeListId;
            return (
              <Pressable
                style={[styles.listChip, active && styles.listChipActive]}
                onPress={() => setActiveListId(item.id)}
              >
                <Text style={[styles.listChipText, active && styles.listChipTextActive]}>
                  {item.name}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      {/* Ítems de la lista */}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Lista vacía</Text>
            <Text style={styles.emptySub}>
              Tocá “+ Agregar producto” para empezar a armar la compra.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={[styles.itemCard, item.is_checked && styles.itemCardChecked]}>
            <Pressable
              style={[styles.checkbox, item.is_checked && styles.checkboxChecked]}
              onPress={() => handleToggleCheck(item)}
            >
              {item.is_checked && <Text style={styles.checkmark}>✓</Text>}
            </Pressable>

            <View style={styles.itemInfo}>
              <Text style={[styles.itemName, item.is_checked && styles.itemNameChecked]}>
                {item.products?.name ?? 'Producto'}
              </Text>
              <Text style={styles.itemMeta}>
                {item.products?.category ?? 'Otros'} · {item.products?.unit_quantity ?? 1}{' '}
                {item.products?.base_unit ?? 'u'}
              </Text>
            </View>

            <View style={styles.qtyRow}>
              <Pressable
                style={styles.qtyBtn}
                onPress={() => handleUpdateQuantity(item, Number(item.quantity) - 1)}
              >
                <Text style={styles.qtyBtnText}>−</Text>
              </Pressable>
              <Text style={styles.qtyText}>{item.quantity}</Text>
              <Pressable
                style={styles.qtyBtn}
                onPress={() => handleUpdateQuantity(item, Number(item.quantity) + 1)}
              >
                <Text style={styles.qtyBtnText}>+</Text>
              </Pressable>
            </View>
          </View>
        )}
      />

      <Pressable
        style={styles.fab}
        onPress={() => setShowAddItem(true)}
        disabled={!activeListId}
      >
        <Text style={styles.fabText}>+ Agregar producto</Text>
      </Pressable>

      {/* Modal: nueva lista */}
      <Modal visible={showNewList} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Nueva lista</Text>
            <TextInput
              style={styles.input}
              placeholder="Ej: Farmacia, Limpieza..."
              placeholderTextColor={colors.textSecondary}
              value={newListName}
              onChangeText={setNewListName}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowNewList(false)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleCreateList}>
                <Text style={styles.confirmText}>Crear</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: agregar producto */}
      <Modal visible={showAddItem} transparent animationType="slide">
        <View style={styles.modalBackdropBottom}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.modalTitle}>Agregar producto</Text>
              <Pressable onPress={() => setShowAddItem(false)}>
                <Text style={styles.cancelText}>Cerrar</Text>
              </Pressable>
            </View>

            <TextInput
              style={styles.input}
              placeholder="Buscar o crear producto..."
              placeholderTextColor={colors.textSecondary}
              value={search}
              onChangeText={setSearch}
              autoFocus
            />

            {search.trim().length > 0 && (
              <Pressable style={styles.quickAddBtn} onPress={handleQuickCreateAndAdd}>
                <Text style={styles.quickAddText}>+ Crear y agregar “{search.trim()}”</Text>
              </Pressable>
            )}

            {loadingCatalog ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />
            ) : (
              <FlatList
                data={catalog}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: 300, marginTop: 8 }}
                renderItem={({ item }) => (
                  <Pressable
                    style={styles.catalogRow}
                    onPress={() => handleAddProduct(item.id)}
                  >
                    <View>
                      <Text style={styles.catalogName}>{item.name}</Text>
                      <Text style={styles.itemMeta}>
                        {item.category} · {item.unit_quantity} {item.base_unit}
                      </Text>
                    </View>
                    <Text style={styles.addSymbol}>+</Text>
                  </Pressable>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  title: { fontSize: 26, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textSecondary },
  newListBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newListBtnText: { color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  tabsRow: { marginBottom: 8 },
  listChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  listChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  listChipText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  listChipTextActive: { color: '#FFFFFF' },
  listContent: { padding: 16, paddingBottom: 100, gap: 10 },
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
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  itemCardChecked: { opacity: 0.65 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: colors.primary },
  checkmark: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 15, fontWeight: '600', color: colors.text },
  itemNameChecked: { textDecorationLine: 'line-through', color: colors.textSecondary },
  itemMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { fontSize: 16, fontWeight: '700', color: colors.text },
  qtyText: { fontSize: 14, fontWeight: '600', color: colors.text, minWidth: 18, textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: 16,
    left: 16,
    bottom: 14,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  fabText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBackdropBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    gap: 14,
  },
  sheetCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
    gap: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 14 },
  cancelText: { color: colors.textSecondary, fontWeight: '600', fontSize: 14 },
  confirmBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  confirmText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  quickAddBtn: {
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  quickAddText: { color: colors.primaryDark, fontWeight: '600', fontSize: 14 },
  catalogRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  catalogName: { fontSize: 15, fontWeight: '500', color: colors.text },
  addSymbol: { fontSize: 22, fontWeight: '600', color: colors.primary },
});