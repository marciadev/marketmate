import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { supabase } from '../../lib/supabase';
import { useHousehold } from '../household/HouseholdContext';
import { colors } from '../../theme/colors';

interface Branch {
  id: string;
  supermarket_id: string;
  name: string;
  address: string | null;
}

interface SupermarketWithBranches {
  id: string;
  name: string;
  supermarket_branches: Branch[];
}

export function SupermarketsScreen() {
  const { household } = useHousehold();
  const [supermarkets, setSupermarkets] = useState<SupermarketWithBranches[]>([]);
  const [loading, setLoading] = useState(true);

  const [showNewSuper, setShowNewSuper] = useState(false);
  const [superName, setSuperName] = useState('');

  const [branchTarget, setBranchTarget] = useState<SupermarketWithBranches | null>(null);
  const [branchName, setBranchName] = useState('');
  const [branchAddress, setBranchAddress] = useState('');

  const loadSupermarkets = useCallback(async () => {
    if (!household) return;
    const { data, error } = await supabase
      .from('supermarkets')
      .select('id, name, supermarket_branches ( id, supermarket_id, name, address )')
      .eq('household_id', household.id)
      .order('name', { ascending: true });

    if (error) {
      Alert.alert('Error cargando supermercados', error.message);
    } else {
      setSupermarkets((data as unknown as SupermarketWithBranches[]) ?? []);
    }
    setLoading(false);
  }, [household]);

  useEffect(() => {
    loadSupermarkets();
  }, [loadSupermarkets]);

  async function handleCreateSupermarket() {
    if (!household || !superName.trim()) return;
    const { error } = await supabase.from('supermarkets').insert({
      household_id: household.id,
      name: superName.trim(),
    });

    if (error) {
      Alert.alert('Error', error.message);
      return;
    }

    setSuperName('');
    setShowNewSuper(false);
    loadSupermarkets();
  }

  async function handleCreateBranch() {
    if (!household || !branchTarget || !branchName.trim()) return;
    const { error } = await supabase.from('supermarket_branches').insert({
      household_id: household.id,
      supermarket_id: branchTarget.id,
      name: branchName.trim(),
      address: branchAddress.trim() || null,
    });

    if (error) {
      Alert.alert('Error', error.message);
      return;
    }

    setBranchName('');
    setBranchAddress('');
    setBranchTarget(null);
    loadSupermarkets();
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
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Supermercados</Text>
          <Text style={styles.subtitle}>{supermarkets.length} cadenas registradas</Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => setShowNewSuper(true)}>
          <Text style={styles.addBtnText}>+ Súper</Text>
        </Pressable>
      </View>

      <FlatList
        data={supermarkets}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Todavía no cargaste supermercados</Text>
            <Text style={styles.emptySub}>
              Agregá los locales donde comprás habitualmente para registrar precios.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.superName}>{item.name}</Text>
              <Pressable onPress={() => setBranchTarget(item)}>
                <Text style={styles.branchLink}>+ Sucursal</Text>
              </Pressable>
            </View>

            {item.supermarket_branches.length === 0 ? (
              <Text style={styles.noBranches}>Sin sucursales cargadas</Text>
            ) : (
              item.supermarket_branches.map((branch) => (
                <View key={branch.id} style={styles.branchRow}>
                  <Text style={styles.branchName}>• {branch.name}</Text>
                  {branch.address ? (
                    <Text style={styles.branchAddress}>{branch.address}</Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        )}
      />

      {/* Modal: nuevo supermercado */}
      <Modal visible={showNewSuper} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Nuevo supermercado</Text>
            <TextInput
              style={styles.input}
              placeholder="Ej: Carrefour, ChangoMás, Día..."
              placeholderTextColor={colors.textSecondary}
              value={superName}
              onChangeText={setSuperName}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setShowNewSuper(false)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleCreateSupermarket}>
                <Text style={styles.confirmText}>Guardar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: nueva sucursal */}
      <Modal visible={branchTarget !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Nueva sucursal · {branchTarget?.name}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Nombre (ej: Centro)"
              placeholderTextColor={colors.textSecondary}
              value={branchName}
              onChangeText={setBranchName}
              autoFocus
            />
            <TextInput
              style={styles.input}
              placeholder="Dirección (opcional)"
              placeholderTextColor={colors.textSecondary}
              value={branchAddress}
              onChangeText={setBranchAddress}
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.cancelBtn} onPress={() => setBranchTarget(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleCreateBranch}>
                <Text style={styles.confirmText}>Guardar</Text>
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
  listContent: { padding: 16, gap: 12 },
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
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  superName: { fontSize: 17, fontWeight: '700', color: colors.text },
  branchLink: { fontSize: 13, fontWeight: '600', color: colors.primary },
  noBranches: { fontSize: 13, color: colors.textSecondary },
  branchRow: { gap: 2, paddingLeft: 4 },
  branchName: { fontSize: 14, color: colors.text, fontWeight: '500' },
  branchAddress: { fontSize: 12, color: colors.textSecondary, paddingLeft: 10 },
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
    gap: 12,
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
});