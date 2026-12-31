import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { Household, HouseholdRole } from '../../types/database';

interface HouseholdContextValue {
  household: Household | null;
  role: HouseholdRole | null;
  loading: boolean;
  refreshHousehold: () => Promise<void>;
  createHousehold: (name: string) => Promise<{ error: string | null }>;
  joinHouseholdByCode: (code: string) => Promise<{ error: string | null }>;
  generateInviteCode: () => Promise<{ code: string | null; error: string | null }>;
}

const HouseholdContext = createContext<HouseholdContextValue | undefined>(undefined);

function randomInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function HouseholdProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [household, setHousehold] = useState<Household | null>(null);
  const [role, setRole] = useState<HouseholdRole | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshHousehold = useCallback(async () => {
    if (!user) {
      setHousehold(null);
      setRole(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data: member, error: memberError } = await supabase
      .from('household_members')
      .select('household_id, role')
      .eq('user_id', user.id)
      .order('joined_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (memberError || !member) {
      setHousehold(null);
      setRole(null);
      setLoading(false);
      return;
    }

    const { data: hh } = await supabase
      .from('households')
      .select('*')
      .eq('id', member.household_id)
      .single();

    setHousehold(hh ?? null);
    setRole((member.role as HouseholdRole) ?? null);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    refreshHousehold();
  }, [refreshHousehold]);

  async function createHousehold(name: string): Promise<{ error: string | null }> {
    if (!user) return { error: 'No hay sesión activa.' };
    const cleanName = name.trim();
    if (!cleanName) return { error: 'Ingresá un nombre para tu hogar.' };

    const { data: hh, error: hhError } = await supabase
      .from('households')
      .insert({ name: cleanName, created_by: user.id })
      .select()
      .single();

    if (hhError || !hh) {
      return { error: hhError?.message ?? 'No se pudo crear el hogar.' };
    }

    const { error: memberError } = await supabase
      .from('household_members')
      .insert({ household_id: hh.id, user_id: user.id, role: 'OWNER' });

    if (memberError) {
      return { error: memberError.message };
    }

    // Crea una lista inicial por defecto
    await supabase.from('shopping_lists').insert({
      household_id: hh.id,
      name: 'Supermercado',
      is_default: true,
      created_by: user.id,
    });

    await refreshHousehold();
    return { error: null };
  }

  async function joinHouseholdByCode(code: string): Promise<{ error: string | null }> {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return { error: 'Ingresá un código de invitación.' };

    const { error } = await supabase.rpc('join_household_by_code', {
      p_code: cleanCode,
    });

    if (error) {
      return { error: error.message };
    }

    await refreshHousehold();
    return { error: null };
  }

  async function generateInviteCode(): Promise<{ code: string | null; error: string | null }> {
    if (!user || !household) {
      return { code: null, error: 'Primero debés pertenecer a un hogar.' };
    }

    const code = randomInviteCode();
    const { error } = await supabase.from('household_invitations').insert({
      household_id: household.id,
      code,
      created_by: user.id,
    });

    if (error) {
      return { code: null, error: error.message };
    }

    return { code, error: null };
  }

  return (
    <HouseholdContext.Provider
      value={{
        household,
        role,
        loading,
        refreshHousehold,
        createHousehold,
        joinHouseholdByCode,
        generateInviteCode,
      }}
    >
      {children}
    </HouseholdContext.Provider>
  );
}

export function useHousehold() {
  const context = useContext(HouseholdContext);
  if (!context) {
    throw new Error('useHousehold debe usarse dentro de un HouseholdProvider');
  }
  return context;
}