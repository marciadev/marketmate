import React, { useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { supabase } from './src/lib/supabase';
import { colors } from './src/theme/colors';
import { Product } from './src/types/database';

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function testConnection() {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .is('household_id', null)
        .limit(5);

      if (error) {
        setError(error.message);
      } else {
        setProducts(data ?? []);
      }
      setLoading(false);
    }

    testConnection();
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <Text style={styles.title}>MarketMate</Text>
      <Text style={styles.subtitle}>Prueba de conexión con Supabase</Text>

      <View style={styles.card}>
        {loading && <ActivityIndicator color={colors.primary} />}
        {error && <Text style={styles.error}>Error: {error}</Text>}
        {!loading && !error && (
          <>
            <Text style={styles.ok}>
              Conectado. Productos globales encontrados: {products.length}
            </Text>
            {products.map((p) => (
              <Text key={p.id} style={styles.item}>
                • {p.name} ({p.unit_quantity} {p.base_unit})
              </Text>
            ))}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  title: {
    fontSize: 30,
    fontWeight: '700',
    color: colors.primary,
  },
  subtitle: {
    fontSize: 15,
    color: colors.textSecondary,
    marginBottom: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  ok: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.primaryDark,
    marginBottom: 4,
  },
  item: {
    fontSize: 14,
    color: colors.text,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
  },
});