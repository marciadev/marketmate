import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useHousehold } from '../household/HouseholdContext';
import { colors } from '../../theme/colors';
import { formatMoney } from '../../utils/pricing';
import { Product } from '../../types/database';

interface ExtractedItem {
  id: string;
  name: string;
  quantity: string;
  unitPrice: string;
  matchedProductId: string | null;
  matchedProductName: string | null;
  createInCatalog: boolean;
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

interface ScanReceiptModalProps {
  visible: boolean;
  supermarkets: SupermarketOption[];
  onClose: () => void;
  onSaved: () => void;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function findBestProductMatch(rawName: string, catalog: Product[]): Product | null {
  const target = normalizeText(rawName);
  if (!target) return null;

  // 1. Coincidencia exacta
  const exact = catalog.find((p) => normalizeText(p.name) === target);
  if (exact) return exact;

  // 2. Coincidencia parcial (ej. "Leche entera 1L" ↔ "Leche entera")
  const partial = catalog.find((p) => {
    const prodName = normalizeText(p.name);
    return (
      prodName.length >= 3 &&
      (target.includes(prodName) || prodName.includes(target))
    );
  });

  return partial ?? null;
}

export function ScanReceiptModal({
  visible,
  supermarkets,
  onClose,
  onSaved,
}: ScanReceiptModalProps) {
  const { user } = useAuth();
  const { household } = useHousehold();

  const [step, setStep] = useState<'pick' | 'scanning' | 'review'>('pick');
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [detectedStore, setDetectedStore] = useState<string | null>(null);
  const [selectedSuperId, setSelectedSuperId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function resetAndClose() {
    setStep('pick');
    setItems([]);
    setDetectedStore(null);
    setSelectedSuperId(null);
    setSelectedBranchId(null);
    onClose();
  }

  async function processImage(base64: string, mimeType?: string) {
    setStep('scanning');

    const [{ data, error }, catalogRes] = await Promise.all([
      supabase.functions.invoke('parse-receipt', {
        body: { imageBase64: base64, mimeType: mimeType || 'image/jpeg' },
      }),
      household
        ? supabase
            .from('products')
            .select('*')
            .or(`household_id.is.null,household_id.eq.${household.id}`)
            .order('name', { ascending: true })
        : Promise.resolve({ data: [] as Product[] }),
    ]);

    if (error || data?.error) {
      Alert.alert(
        'No se pudo leer el ticket',
        data?.error ?? error?.message ?? 'Probá con una foto más nítida.'
      );
      setStep('pick');
      return;
    }

    const catalog = (catalogRes.data ?? []) as Product[];

    const extracted: ExtractedItem[] = (data?.items ?? []).map(
      (item: { name?: string; quantity?: number; unit_price?: number }, idx: number) => {
        const cleanName = String(item.name ?? 'Producto').trim();
        const match = findBestProductMatch(cleanName, catalog);

        return {
          id: `${Date.now()}-${idx}`,
          name: cleanName,
          quantity: String(item.quantity ?? 1),
          unitPrice: String(item.unit_price ?? 0),
          matchedProductId: match?.id ?? null,
          matchedProductName: match?.name ?? null,
          createInCatalog: !match,
        };
      }
    );

    if (extracted.length === 0) {
      Alert.alert(
        'Sin productos detectados',
        'No encontramos ítems en la foto. Intentá con mejor luz o encuadre.'
      );
      setStep('pick');
      return;
    }

    setDetectedStore(data?.supermarket_name ?? null);
    setItems(extracted);

    if (data?.supermarket_name) {
      const lower = String(data.supermarket_name).toLowerCase();
      const match = supermarkets.find(
        (s) =>
          s.name.toLowerCase().includes(lower) || lower.includes(s.name.toLowerCase())
      );
      setSelectedSuperId(match?.id ?? supermarkets[0]?.id ?? null);
    } else {
      setSelectedSuperId(supermarkets[0]?.id ?? null);
    }

    setStep('review');
  }

  async function pickFromCamera() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permiso requerido', 'Necesitamos acceso a la cámara para escanear el ticket.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      base64: true,
    });

    if (!result.canceled && result.assets[0]?.base64) {
      await processImage(result.assets[0].base64, result.assets[0].mimeType);
    }
  }

  async function pickFromGallery() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permiso requerido', 'Necesitamos acceso a la galería para elegir el ticket.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      base64: true,
    });

    if (!result.canceled && result.assets[0]?.base64) {
      await processImage(result.assets[0].base64, result.assets[0].mimeType);
    }
  }

  function updateItem(id: string, field: 'name' | 'quantity' | 'unitPrice', value: string) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  }

  function toggleItemCatalogAction(id: string) {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        // Si estaba vinculado, lo desvincula y pasa a "crear en catálogo"
        if (item.matchedProductId) {
          return {
            ...item,
            matchedProductId: null,
            matchedProductName: null,
            createInCatalog: true,
          };
        }
        // Si no estaba vinculado, alterna si se crea en catálogo o no
        return { ...item, createInCatalog: !item.createInCatalog };
      })
    );
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  const totalAmount = items.reduce((sum, item) => {
    const qty = Number(item.quantity.replace(',', '.')) || 0;
    const price = Number(item.unitPrice.replace(',', '.')) || 0;
    return sum + qty * price;
  }, 0);

  async function handleSavePurchase() {
    if (!household || !user || items.length === 0) return;
    setSaving(true);

    try {
      const { data: purchase, error: purchaseError } = await supabase
        .from('purchases')
        .insert({
          household_id: household.id,
          supermarket_id: selectedSuperId,
          branch_id: selectedBranchId,
          purchased_at: new Date().toISOString(),
          total_amount: Number(totalAmount.toFixed(2)),
          currency: 'ARS',
          notes: detectedStore
            ? `Escaneado desde ticket (${detectedStore})`
            : 'Escaneado desde ticket',
          created_by: user.id,
        })
        .select()
        .single();

      if (purchaseError || !purchase) {
        throw new Error(purchaseError?.message ?? 'No se pudo guardar la compra.');
      }

      const purchaseItemsPayload: {
        household_id: string;
        purchase_id: string;
        product_id: string | null;
        product_name_snapshot: string;
        quantity: number;
        unit_price: number;
        subtotal: number;
        currency: string;
      }[] = [];

      const priceRecordsPayload: {
        household_id: string;
        product_id: string;
        supermarket_id: string;
        branch_id: string | null;
        price: number;
        currency: string;
        source: 'purchase';
        recorded_at: string;
        recorded_by: string;
      }[] = [];

      const nowIso = new Date().toISOString();

      for (const item of items) {
        const cleanName = item.name.trim() || 'Producto';
        const qty = Math.max(Number(item.quantity.replace(',', '.')) || 1, 0.001);
        const price = Math.max(Number(item.unitPrice.replace(',', '.')) || 0, 0);

        let productId = item.matchedProductId;

        if (!productId && item.createInCatalog) {
          const { data: createdProduct, error: prodError } = await supabase
            .from('products')
            .insert({
              household_id: household.id,
              name: cleanName,
              category: 'Otros',
              unit_quantity: 1,
              base_unit: 'u',
            })
            .select('id')
            .single();

          if (!prodError && createdProduct) {
            productId = createdProduct.id;
          }
        }

        purchaseItemsPayload.push({
          household_id: household.id,
          purchase_id: purchase.id,
          product_id: productId,
          product_name_snapshot: cleanName,
          quantity: qty,
          unit_price: price,
          subtotal: Number((qty * price).toFixed(2)),
          currency: 'ARS',
        });

        if (productId && selectedSuperId && price > 0) {
          priceRecordsPayload.push({
            household_id: household.id,
            product_id: productId,
            supermarket_id: selectedSuperId,
            branch_id: selectedBranchId,
            price,
            currency: 'ARS',
            source: 'purchase',
            recorded_at: nowIso,
            recorded_by: user.id,
          });
        }
      }

      const { error: itemsError } = await supabase
        .from('purchase_items')
        .insert(purchaseItemsPayload);

      if (itemsError) {
        throw new Error(itemsError.message);
      }

      if (priceRecordsPayload.length > 0) {
        const { error: pricesError } = await supabase
          .from('product_prices')
          .insert(priceRecordsPayload);

        if (pricesError) {
          throw new Error(pricesError.message);
        }
      }

      resetAndClose();
      onSaved();
      Alert.alert(
        'Compra guardada',
        priceRecordsPayload.length > 0
          ? `Se actualizaron ${priceRecordsPayload.length} precios en tu catálogo y comparador.`
          : 'El ticket escaneado ya aparece en tu historial.'
      );
    } catch (err) {
      Alert.alert('Error al guardar', err instanceof Error ? err.message : 'Intentalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  const selectedSuper = supermarkets.find((s) => s.id === selectedSuperId) ?? null;

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {step === 'pick' && 'Escanear ticket'}
              {step === 'scanning' && 'Analizando ticket...'}
              {step === 'review' && 'Revisar productos'}
            </Text>
            <Pressable onPress={resetAndClose} disabled={saving}>
              <Text style={styles.closeText}>Cerrar</Text>
            </Pressable>
          </View>

          {step === 'pick' && (
            <View style={styles.pickContainer}>
              <Text style={styles.subtitle}>
                Sacá una foto clara del ticket o elegila desde tu galería. Vas a poder corregir nombres y precios antes de guardar.
              </Text>
              <Pressable style={styles.primaryBtn} onPress={pickFromCamera}>
                <Text style={styles.primaryBtnText}>Abrir cámara</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={pickFromGallery}>
                <Text style={styles.secondaryBtnText}>Elegir de la galería</Text>
              </Pressable>
            </View>
          )}

          {step === 'scanning' && (
            <View style={styles.scanningBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.subtitle}>Extrayendo productos y precios con IA...</Text>
            </View>
          )}

          {step === 'review' && (
            <>
              <ScrollView style={{ maxHeight: 430 }} contentContainerStyle={{ gap: 10 }}>
                {detectedStore && (
                  <Text style={styles.detectedText}>
                    Local detectado: {detectedStore}
                  </Text>
                )}

                {supermarkets.length > 0 && (
                  <>
                    <Text style={styles.label}>Supermercado</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={styles.chipRow}>
                        {supermarkets.map((s) => (
                          <Pressable
                            key={s.id}
                            style={[styles.chip, selectedSuperId === s.id && styles.chipActive]}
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
                            style={[styles.chip, selectedBranchId === b.id && styles.chipActive]}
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

                <Text style={styles.label}>Productos detectados ({items.length})</Text>
                {items.map((item) => (
                  <View key={item.id} style={styles.itemBlock}>
                    <View style={styles.itemRow}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        value={item.name}
                        onChangeText={(v) => updateItem(item.id, 'name', v)}
                        placeholder="Producto"
                        placeholderTextColor={colors.textSecondary}
                      />
                      <TextInput
                        style={[styles.input, styles.qtyInput]}
                        value={item.quantity}
                        onChangeText={(v) => updateItem(item.id, 'quantity', v)}
                        keyboardType="decimal-pad"
                      />
                      <TextInput
                        style={[styles.input, styles.priceInput]}
                        value={item.unitPrice}
                        onChangeText={(v) => updateItem(item.id, 'unitPrice', v)}
                        keyboardType="decimal-pad"
                      />
                      <Pressable onPress={() => removeItem(item.id)} style={styles.deleteBtn}>
                        <Text style={styles.deleteText}>✕</Text>
                      </Pressable>
                    </View>

                    <Pressable
                      style={[
                        styles.linkBadge,
                        item.matchedProductId && styles.linkBadgeMatched,
                      ]}
                      onPress={() => toggleItemCatalogAction(item.id)}
                    >
                      <Text
                        style={[
                          styles.linkBadgeText,
                          item.matchedProductId && styles.linkBadgeTextMatched,
                        ]}
                      >
                        {item.matchedProductId
                          ? `Vinculado: ${item.matchedProductName} (tocá para desvincular)`
                          : item.createInCatalog
                          ? '+ Se creará en catálogo (tocá para omitir)'
                          : 'Solo en historial (tocá para crear en catálogo)'}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>

              <View style={styles.footer}>
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Total estimado</Text>
                  <Text style={styles.totalValue}>{formatMoney(totalAmount)}</Text>
                </View>
                <Pressable
                  style={[styles.primaryBtn, saving && { opacity: 0.7 }]}
                  onPress={handleSavePurchase}
                  disabled={saving || items.length === 0}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Guardar compra</Text>
                  )}
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
    gap: 12,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  closeText: { color: colors.textSecondary, fontWeight: '600', fontSize: 14 },
  pickContainer: { gap: 12, paddingVertical: 8 },
  subtitle: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  scanningBox: { alignItems: 'center', paddingVertical: 40, gap: 14 },
  detectedText: { fontSize: 13, fontWeight: '600', color: colors.primaryDark },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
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
  itemBlock: { gap: 4 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.text,
    backgroundColor: colors.background,
  },
  qtyInput: { width: 46, textAlign: 'center' },
  priceInput: { width: 78, textAlign: 'right' },
  deleteBtn: { paddingHorizontal: 6, paddingVertical: 8 },
  deleteText: { color: colors.danger, fontWeight: '700', fontSize: 15 },
  linkBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  linkBadgeMatched: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  linkBadgeText: { fontSize: 11, color: colors.textSecondary, fontWeight: '500' },
  linkBadgeTextMatched: { color: colors.primaryDark, fontWeight: '600' },
  footer: { gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  totalValue: { fontSize: 20, fontWeight: '700', color: colors.primaryDark },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { color: colors.primaryDark, fontSize: 15, fontWeight: '600' },
});