export type HouseholdRole = 'OWNER' | 'MEMBER';
export type PriceSource = 'manual' | 'purchase';

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface Household {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
}

export interface Product {
  id: string;
  household_id: string | null;
  name: string;
  category: string;
  brand: string | null;
  unit_quantity: number;
  base_unit: string;
  created_at: string;
}

export interface ShoppingList {
  id: string;
  household_id: string;
  name: string;
  is_default: boolean;
  created_by: string;
  created_at: string;
}

export interface ShoppingListItem {
  id: string;
  household_id: string;
  list_id: string;
  product_id: string;
  quantity: number;
  is_checked: boolean;
  note: string | null;
  added_by: string;
  updated_at: string;
  created_at: string;
}