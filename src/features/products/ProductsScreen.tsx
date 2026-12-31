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
import { Product } from '../../types/database';

interface LatestPriceInfo {
  price: number;
  currency: string;
  supermarket_name: string;
  recorded_at: string;
}

interface SupermarketOption {
  id: string;
  name: string;
}

const CATEGORIES = ['Almacén', 'Lácteos', 'Frescos', 'Limpieza', 'Bebidas', 'Otros'];
const UNITS = ['u', 'kg', 'g', 'l', 'ml', 'paquete'];

export function ProductsScreen() {
  const { user } = useAuth();
  const { household } = useHousehold();

  const [products, setProducts] = useState<Product[]>([]);
  const [latestPrices, setLatestPrices] = useState<Record<string, LatestPriceInfo>>({});
  const [supermarkets, setSupermarkets] = useState<SupermarketOption[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Modal: nuevo producto
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Almacén');
  const [unitQuantity, setUnitQuantity] = useState('1');
  const [baseUnit, setBaseUnit] = useState('u');

  // Modal: cargar precio
  const [priceTarget, setPriceTarget] = useState<Product | null>(null);
  const [priceValue, setPriceValue] = useState('');
  const [selectedSuperId, setSelectedSuperId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!household) return;

    const [{ data: prodData, error: prodErr }, { data: priceData }, { data: superData }] =
      await Promise.all([
        supabase
          .from('products')
          .select('*')
          .or(`household_id.is.null,household_id.eq.${household.id}`)
          .order('name', { ascending: true }),
        supabase
          .from('product_prices')
          .select('product_id, price, currency, recorded_at, supermarkets ( name )')
          .eq('household_id', household.id)
          .order('recorded_at', { ascending: false }),
        supabase
          .from('supermarkets')
          .select('id, name')
          .eq('household_id', household.id)
          .order('name', { ascending: true }),
      ]);

    if (prodErr) {
      Alert.alert('Error cargando productos', prodErr.message);
    } else {
      setProducts(prodData ?? []);
    }

    const priceMap: Record<string, LatestPriceInfo> = {};
    for (const row of (priceData ?? []) as unknown as {
      product_id: string;
      price: number;
      currency: string;
      recorded_at: string;
      supermarkets: { name: string } | null;
    }[]) {
      if (!priceMap[row.product_id]) {
        priceMap[row.product_id] = {
          price: Number(row.price),
          currency: row.currency,
          supermarket_name: row.supermarkets?.name ?? 'Súper',
          recorded_at: row.recorded_at,
        };
      }
    }
    setLatestPrices(priceMap);

    const supers = superData ?? [];
    setSupermarkets(supers);
    setSelectedSuperId((prev) =>
      prev && supers.some((s) => s.id === prev) ? prev : supers[0]?.id ?? null
    );
    setLoading(false);
  }, [household]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateProduct() {
    if (!household || !name.trim()) return;
    const qty = Number(unitQuantity.replace(',', '.'));
    if (Number.isNaN(qty) || qty <= 0) {
      Alert.alert('Cantidad inválida', 'Ingresá un número mayor a 0.');
      return;
    }

    const { error } = await supabase.from('products').insert({
      household_id: household.id,
      name: name.trim(),
      brand: brand.trim() || null,
      category,
      unit_quantity: qty,
      base_unit: baseUnit,
    });

    if (error) {
      Alert.alert('Error creando producto', error.message);
      return;
    }

    setName('');
    setBrand('');
    setUnitQuantity('1');
    setShowNewProduct(false);
    loadData();
  }

  async function handleSavePrice() {
    if (!household || !user || !priceTarget) return;
    if (!selectedSuperId) {
      Alert.alert('Falta supermercado', 'Primero cargá un supermercado en la pestaña Súpers.');
      return;
    }

    const parsed = Number(priceValue.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed <= 0) {
      Alert.alert('Precio inválido', 'Ingresá un monto mayor a 0.');
      return;
    }

    const { error } = await supabase.from('product_prices').insert({
      household_id: household.id,
      product_id: priceTarget.id,
      supermarket_id: selectedSuperId,
      price: parsed,
      currency: 'ARS',
      source: 'manual',
      recorded_by: user.id,
    });

    if (error) {
      Alert.alert('Error guardando precio', error.message);
      return;
    }

    setPriceValue('');
    setPriceTarget(null);
    loadData();
  }

  const filtered = products.filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase())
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
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Productos</Text>
          <Text style={styles.subtitle}>{products.length} en catálogo</Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => setShowNewProduct(true)}>
          <Text style={styles.addBtnText}>+ Producto</Text>
        </Pressable>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar producto..."
          placeholderTextColor={colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const info = latestPrices[item.id];
          return (
            <View style={styles.card}>
              <View style={styles.cardInfo}>
                <Text style={styles.productName}>
                  {item.name}
                  {item.brand ? ` · ${item.brand}` : ''}
                </Text>
                <Text style={styles.meta}>
                  {item.category} · {item.unit_quantity} {item.base_unit}
                  {item.household_id === null ? ' · Global' : ' · Hogar'}
                </Text>
                {info ? (
                  <Text style={styles.priceText}>
                    ${info.price.toLocaleString('es-AR')} en {info.supermarket_name}
                  </Text>
                ) : (
                  <Text style={styles.noPrice}>Sin precio registrado</Text>
                )}
              </View>

              <Pressable
                style={styles.priceBtn}
                onPress={() => {
                  setPriceTarget(item);
                  setPriceValue(info ? String(info.price) : '');
                }}
              >
                <Text style={styles.priceBtnText}>Precio</Text>
              </Pressable>
            </View>
          );
        }}
      />

      {/* Modal: nuevo producto */}
      <Modal visible={showNewProduct} transparent animationType="slide">
        <View style={styles.modalBackdropBottom}>
          <View style={styles.sheetCard}>
            <Text style={styles.modalTitle}>Nuevo producto del hogar</Text>

            <TextInput
              style={styles.input}
              placeholder="Nombre (ej: Yogur natural)"
              placeholderTextColor={colors.textSecondary}
              value={name}
              onChangeText={setName}
            />
            <TextInput
              style={styles.input}
              placeholder="Marca (opcional)"
              placeholderTextColor={colors.textSecondary}
              value={brand}
              onChangeText={setBrand}
            />

            <Text style={styles.label}>Categoría</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.chipRow}>
                {CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat}
                    style={[styles.chip, category === cat && styles.chipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        category === cat && styles.chipTextActive,
                      ]}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            <View style={styles.row}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.label}>Contenido</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  value={unitQuantity}
                  onChangeText={setUnitQuantity}
                />
              </View>
              <View style={{ flex: 1.5, gap: 6 }}>
                <Text style={styles.label}>Unidad</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipRow}>
                    {UNITS.map((u) => (
                      <Pressable
                        key={u}
                        style={[styles.chip, baseUnit === u && styles.chipActive]}
                        onPress={() => setBaseUnit(u)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            baseUnit === u && styles.chipTextActive,
                          ]}
                        >
                          {u}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              </View>
            </View>

            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowNewProduct(false)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleCreateProduct}>
                <Text style={styles.confirmText}>Crear</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: cargar precio manual */}
      <Modal visible={priceTarget !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cargar precio · {priceTarget?.name}</Text>

            {supermarkets.length === 0 ? (
              <Text style={styles.noPrice}>
                Primero agregá un supermercado en la pestaña Súpers.
              </Text>
            ) : (
              <>
                <Text style={styles.label}>Supermercado</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chipRow}>
                    {supermarkets.map((s) => (
                      <Pressable
                        key={s.id}
                        style={[styles.chip, selectedSuperId === s.id && styles.chipActive]}
                        onPress={() => setSelectedSuperId(s.id)}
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

                <Text style={styles.label}>Precio (ARS)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ej: 2850"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="decimal-pad"
                  value={priceValue}
                  onChangeText={setPriceValue}
                  autoFocus
                />
              </>
            )}

            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setPriceTarget(null)}>
                <Text style={styles.cancelText}>Cerrar</Text>
              </Pressable>
              {supermarkets.length > 0 && (
                <Pressable style={styles.confirmBtn} onPress={handleSavePrice}>
                  <Text style={styles.confirmText}>Guardar</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  addBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  addBtnText: { color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  searchWrap: { paddingHorizontal: 16, marginBottom: 8 },
  searchInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
  listContent: { padding: 16, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  cardInfo: { flex: 1, gap: 3 },
  productName: { fontSize: 15, fontWeight: '600', color: colors.text },
  meta: { fontSize: 12, color: colors.textSecondary },
  priceText: { fontSize: 13, fontWeight: '700', color: colors.primaryDark, marginTop: 2 },
  noPrice: { fontSize: 12, color: colors.textSecondary, fontStyle: 'italic' },
  priceBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  priceBtnText: { color: colors.primaryDark, fontSize: 13, fontWeight: '600' },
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
    gap: 12,
  },
  sheetCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 30,
    gap: 10,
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
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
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
});