import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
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
import { loadCache, saveCache } from '../../utils/offlineCache';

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

interface BranchOption {
  id: string;
  name: string;
}

interface SupermarketOption {
  id: string;
  name: string;
  supermarket_branches: BranchOption[];
}

function formatMoney(value: number) {
  return `$${Number(value).toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function ListsScreen() {
  const { user } = useAuth();
  const { household } = useHousehold();

  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [items, setItems] = useState<ListItemRow[]>([]);
  const [latestPrices, setLatestPrices] = useState<Record<string, number>>({});
  const [supermarkets, setSupermarkets] = useState<SupermarketOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [memberNames, setMemberNames] = useState<Record<string, string>>({});

  const [isOffline, setIsOffline] = useState(false);

  // Modales
  const [showNewList, setShowNewList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [showCompareList, setShowCompareList] = useState(false);
  const [pricesBySuper, setPricesBySuper] = useState<
    Record<string, Record<string, number>>
  >({});

  const [showAddItem, setShowAddItem] = useState(false);
  const [search, setSearch] = useState('');
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  // Modal: finalizar compra
  const [showFinalize, setShowFinalize] = useState(false);
  const [selectedSuperId, setSelectedSuperId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [finalizing, setFinalizing] = useState(false);

  const loadLists = useCallback(async () => {
    if (!household) return;
    const cacheKey = `lists:${household.id}`;

    try {
      const { data, error } = await supabase
        .from('shopping_lists')
        .select('*')
        .eq('household_id', household.id)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true });

      if (error) throw error;

      const nextLists = data ?? [];
      setLists(nextLists);
      setActiveListId((prev) =>
        prev && nextLists.some((l) => l.id === prev) ? prev : nextLists[0]?.id ?? null
      );
      setIsOffline(false);
      await saveCache(cacheKey, nextLists);
    } catch {
      const cached = await loadCache<ShoppingList[]>(cacheKey);
      if (cached) {
        setLists(cached);
        setActiveListId((prev) =>
          prev && cached.some((l) => l.id === prev) ? prev : cached[0]?.id ?? null
        );
        setIsOffline(true);
      } else {
        Alert.alert(
          'Sin conexión',
          'No se pudieron cargar tus listas y todavía no hay una copia guardada.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [household]);

  const loadLatestPrices = useCallback(async () => {
    if (!household) return;
    const cacheKey = `prices:${household.id}`;

    try {
      const { data, error } = await supabase
        .from('product_prices')
        .select('product_id, supermarket_id, price, recorded_at')
        .eq('household_id', household.id)
        .order('recorded_at', { ascending: false });

      if (error) throw error;

      const map: Record<string, number> = {};
      const bySuper: Record<string, Record<string, number>> = {};

      for (const row of data ?? []) {
        if (map[row.product_id] === undefined) {
          map[row.product_id] = Number(row.price);
        }
        if (!bySuper[row.supermarket_id]) bySuper[row.supermarket_id] = {};
        if (bySuper[row.supermarket_id][row.product_id] === undefined) {
          bySuper[row.supermarket_id][row.product_id] = Number(row.price);
        }
      }

      setLatestPrices(map);
      setPricesBySuper(bySuper);
      await saveCache(cacheKey, { map, bySuper });
    } catch {
      const cached = await loadCache<{
        map: Record<string, number>;
        bySuper: Record<string, Record<string, number>>;
      }>(cacheKey);

      if (cached) {
        setLatestPrices(cached.map);
        setPricesBySuper(cached.bySuper);
        setIsOffline(true);
      }
    }
  }, [household]);

  const loadItems = useCallback(async (listId: string | null) => {
    if (!listId) {
      setItems([]);
      return;
    }

    const cacheKey = `items:${listId}`;

    try {
      const { data, error } = await supabase
        .from('shopping_list_items')
        .select(
          'id, list_id, product_id, quantity, is_checked, added_by, products ( id, name, category, unit_quantity, base_unit )'
        )
        .eq('list_id', listId)
        .order('is_checked', { ascending: true })
        .order('created_at', { ascending: false });

      if (error) throw error;

      const nextItems = (data as unknown as ListItemRow[]) ?? [];
      setItems(nextItems);
      setIsOffline(false);
      await saveCache(cacheKey, nextItems);
    } catch {
      const cached = await loadCache<ListItemRow[]>(cacheKey);
      if (cached) {
        setItems(cached);
        setIsOffline(true);
      }
    }
  }, []);

  const loadSupermarkets = useCallback(async () => {
    if (!household) return;
    const { data } = await supabase
      .from('supermarkets')
      .select('id, name, supermarket_branches ( id, name )')
      .eq('household_id', household.id)
      .order('name', { ascending: true });

    const list = (data as unknown as SupermarketOption[]) ?? [];
    setSupermarkets(list);
    setSelectedSuperId((prev) =>
      prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? null
    );
  }, [household]);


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

  const loadMembers = useCallback(async () => {
    if (!household) return;
    const { data } = await supabase
      .from('household_members')
      .select('user_id, profiles ( display_name )')
      .eq('household_id', household.id);

    const map: Record<string, string> = {};
    for (const row of (data ?? []) as unknown as {
      user_id: string;
      profiles: { display_name: string | null } | null;
    }[]) {
      if (row.profiles?.display_name) {
        map[row.user_id] = row.profiles.display_name;
      }
    }
    setMemberNames(map);
  }, [household]);

  useEffect(() => {
    loadLists();
    loadLatestPrices();
    loadSupermarkets();
    loadMembers();
  }, [loadLists, loadLatestPrices, loadSupermarkets, loadMembers]);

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

  function handleDeleteActiveList(list: ShoppingList) {
    if (lists.length <= 1) {
      Alert.alert('No se puede eliminar', 'Necesitás tener al menos una lista activa.');
      return;
    }

    Alert.alert(
      'Eliminar lista',
      `¿Eliminar "${list.name}" y sus ítems pendientes? El historial de compras no se borrará.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase
              .from('shopping_lists')
              .delete()
              .eq('id', list.id);

            if (error) {
              Alert.alert('Error al eliminar lista', error.message);
              return;
            }
            await loadLists();
          },
        },
      ]
    );
  }

  async function handleAddProduct(productId: string) {
    if (!household || !user || !activeListId) return;

    const existing = items.find((i) => i.product_id === productId && !i.is_checked);
    if (existing) {
      await handleUpdateQuantity(existing, Number(existing.quantity) + 1);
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

  const checkedItems = items.filter((i) => i.is_checked);
  const pendingItems = items.filter((i) => !i.is_checked);

  let estimatedTotal = 0;
  let missingPriceCount = 0;
  for (const item of items) {
    const price = latestPrices[item.product_id];
    if (price !== undefined) {
      estimatedTotal += price * Number(item.quantity);
    } else {
      missingPriceCount += 1;
    }
  }

  function openFinalizeModal() {
    const initial: Record<string, string> = {};
    for (const item of checkedItems) {
      const known = latestPrices[item.product_id];
      initial[item.id] = known !== undefined ? String(known) : '';
    }
    setPriceInputs(initial);
    setPurchaseNotes('');
    setSelectedBranchId(null);
    setShowFinalize(true);
  }

  async function handleConfirmFinalize() {
    if (!activeListId) return;
    setFinalizing(true);

    const payloadItems = checkedItems.map((item) => {
      const raw = (priceInputs[item.id] ?? '').replace(',', '.');
      const parsed = Number(raw);
      return {
        list_item_id: item.id,
        unit_price: Number.isNaN(parsed) || parsed < 0 ? 0 : parsed,
      };
    });

    const { error } = await supabase.rpc('finalize_purchase', {
      p_list_id: activeListId,
      p_supermarket_id: selectedSuperId,
      p_branch_id: selectedBranchId,
      p_notes: purchaseNotes.trim() || null,
      p_currency: 'ARS',
      p_items: payloadItems,
    });

    setFinalizing(false);

    if (error) {
      Alert.alert('No se pudo finalizar la compra', error.message);
      return;
    }

    setShowFinalize(false);
    await Promise.all([loadItems(activeListId), loadLatestPrices()]);
    Alert.alert(
      'Compra registrada',
      'Los productos comprados se guardaron en la pestaña Gastos.'
    );
  }

  const selectedSuper = supermarkets.find((s) => s.id === selectedSuperId) ?? null;

  const comparisonResults = supermarkets
    .map((s) => {
      const superMap = pricesBySuper[s.id] ?? {};
      let total = 0;
      let covered = 0;
      let missing = 0;

      for (const item of pendingItems) {
        const unitPrice = superMap[item.product_id];
        if (unitPrice !== undefined) {
          total += unitPrice * Number(item.quantity);
          covered += 1;
        } else {
          missing += 1;
        }
      }

      return {
        id: s.id,
        name: s.name,
        total,
        covered,
        missing,
      };
    })
    .filter((r) => r.covered > 0)
    .sort((a, b) => a.missing - b.missing || a.total - b.total);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Listas</Text>
          <Text style={styles.subtitle}>
            {pendingItems.length} pendientes · {checkedItems.length} comprados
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
                onLongPress={() => handleDeleteActiveList(item)}
              >
                <Text style={[styles.listChipText, active && styles.listChipTextActive]}>
                  {item.name}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      {isOffline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineText}>
            Sin conexión · Mostrando datos guardados
          </Text>
          <Pressable
            onPress={() => {
              loadLists();
              loadItems(activeListId);
              loadLatestPrices();
            }}
          >
            <Text style={styles.offlineRetry}>Reintentar</Text>
          </Pressable>
        </View>
      )}

      {/* Presupuesto estimado */}
      {items.length > 0 && (
        <Pressable
          style={styles.budgetBar}
          onPress={() => {
            if (comparisonResults.length > 0) setShowCompareList(true);
          }}
        >
          <View>
            <Text style={styles.budgetLabel}>Presupuesto estimado</Text>
            <Text style={styles.budgetMeta}>
              {missingPriceCount > 0
                ? `${missingPriceCount} sin precio registrado`
                : 'Todos los productos tienen precio'}
              {comparisonResults.length > 1 ? ' · Tocá para comparar súpers' : ''}
            </Text>
          </View>
          <Text style={styles.budgetValue}>{formatMoney(estimatedTotal)}</Text>
        </Pressable>
      )}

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
        renderItem={({ item }) => {
          const unitPrice = latestPrices[item.product_id];
          return (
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
                  {unitPrice !== undefined
                    ? ` · ${formatMoney(unitPrice * Number(item.quantity))}`
                    : ''}
                </Text>
                {memberNames[item.added_by] ? (
                  <Text style={styles.itemMeta}>
                    Agregado por {item.added_by === user?.id ? 'vos' : memberNames[item.added_by]}
                  </Text>
                ) : null}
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
          );
        }}
      />

      {/* Acciones inferiores */}
      <View style={styles.bottomActions}>
        {checkedItems.length > 0 && (
          <Pressable style={styles.finalizeBtn} onPress={openFinalizeModal}>
            <Text style={styles.finalizeBtnText}>
              Finalizar compra ({checkedItems.length})
            </Text>
          </Pressable>
        )}
        <Pressable
          style={styles.fab}
          onPress={() => setShowAddItem(true)}
          disabled={!activeListId}
        >
          <Text style={styles.fabText}>+ Agregar producto</Text>
        </Pressable>
      </View>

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

      {/* Modal: finalizar compra */}
      <Modal visible={showFinalize} transparent animationType="slide">
        <View style={styles.modalBackdropBottom}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.modalTitle}>Finalizar compra</Text>
              <Pressable onPress={() => setShowFinalize(false)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 12 }}>
              {supermarkets.length > 0 && (
                <>
                  <Text style={styles.label}>Supermercado</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.chipRow}>
                      {supermarkets.map((s) => (
                        <Pressable
                          key={s.id}
                          style={[
                            styles.chip,
                            selectedSuperId === s.id && styles.chipActive,
                          ]}
                          onPress={() => {
                            setSelectedSuperId(s.id);
                            setSelectedBranchId(null);
                          }}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              selectedSuperId === s.id && styles.chipTextActive,
                            ]}
                          >
                            {s.name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                </>
              )}

              {selectedSuper && selectedSuper.supermarket_branches.length > 0 && (
                <>
                  <Text style={styles.label}>Sucursal (opcional)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.chipRow}>
                      {selectedSuper.supermarket_branches.map((b) => (
                        <Pressable
                          key={b.id}
                          style={[
                            styles.chip,
                            selectedBranchId === b.id && styles.chipActive,
                          ]}
                          onPress={() =>
                            setSelectedBranchId(selectedBranchId === b.id ? null : b.id)
                          }
                        >
                          <Text
                            style={[
                              styles.chipText,
                              selectedBranchId === b.id && styles.chipTextActive,
                            ]}
                          >
                            {b.name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </ScrollView>
                </>
              )}

              <Text style={styles.label}>Precio unitario pagado (ARS)</Text>
              {checkedItems.map((item) => (
                <View key={item.id} style={styles.finalizeItemRow}>
                  <Text style={styles.finalizeItemName} numberOfLines={1}>
                    {item.quantity}× {item.products?.name ?? 'Producto'}
                  </Text>
                  <TextInput
                    style={styles.finalizePriceInput}
                    placeholder="0"
                    placeholderTextColor={colors.textSecondary}
                    keyboardType="decimal-pad"
                    value={priceInputs[item.id] ?? ''}
                    onChangeText={(val) =>
                      setPriceInputs((prev) => ({ ...prev, [item.id]: val }))
                    }
                  />
                </View>
              ))}

              <TextInput
                style={styles.input}
                placeholder="Notas (opcional)"
                placeholderTextColor={colors.textSecondary}
                value={purchaseNotes}
                onChangeText={setPurchaseNotes}
              />
            </ScrollView>

            <Pressable
              style={[styles.confirmBtn, { alignItems: 'center', paddingVertical: 14 }]}
              onPress={handleConfirmFinalize}
              disabled={finalizing}
            >
              {finalizing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmText}>Guardar compra</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
      {/* Modal: ¿dónde conviene comprar esta lista? */}
      <Modal visible={showCompareList} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>¿Dónde conviene comprar?</Text>
            <Text style={styles.itemMeta}>
              Comparación basada en {pendingItems.length} productos pendientes.
            </Text>

            {comparisonResults.map((res, idx) => {
              const isBest = idx === 0;
              return (
                <View
                  key={res.id}
                  style={[
                    styles.compareCard,
                    isBest && styles.compareCardBest,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.compareName}>
                      {res.name}
                      {isBest ? ' · Mejor opción' : ''}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {res.covered}/{pendingItems.length} con precio
                      {res.missing > 0 ? ` · faltan ${res.missing}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.compareTotal}>{formatMoney(res.total)}</Text>
                </View>
              );
            })}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.confirmBtn}
                onPress={() => setShowCompareList(false)}
              >
                <Text style={styles.confirmText}>Cerrar</Text>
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
  budgetBar: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  budgetLabel: { fontSize: 13, fontWeight: '700', color: colors.primaryDark },
  budgetMeta: { fontSize: 11, color: colors.primaryDark },
  budgetValue: { fontSize: 18, fontWeight: '700', color: colors.primaryDark },
  listContent: { padding: 16, paddingBottom: 130, gap: 10 },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  compareCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  compareCardBest: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  compareName: { fontSize: 14, fontWeight: '700', color: colors.text },
  compareTotal: { fontSize: 16, fontWeight: '700', color: colors.primaryDark },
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
  bottomActions: {
    position: 'absolute',
    right: 16,
    left: 16,
    bottom: 14,
    gap: 8,
  },
  finalizeBtn: {
    backgroundColor: colors.primaryDark,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  finalizeBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  fab: {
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
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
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
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
  chipTextActive: { color: '#FFFFFF' },
  finalizeItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  finalizeItemName: { flex: 1, fontSize: 14, color: colors.text, fontWeight: '500' },
  finalizePriceInput: {
    width: 100,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    textAlign: 'right',
    color: colors.text,
    backgroundColor: colors.background,
  },
  offlineBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: '#FEF6E7',
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  offlineText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.warning,
    flex: 1,
  },
  offlineRetry: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    marginLeft: 8,
  },
});