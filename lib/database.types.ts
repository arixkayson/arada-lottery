export type DatabaseId = number | string;

export type LotteryRow = {
  id: DatabaseId;
  title: string;
  prize_title: string | null;
  second_prize: number | null;
  ticket_price: number;
  total_tickets: number;
  prefix: string;
  status: string;
  draw_date: string;
  draw_time: string | null;
  winning_ticket: string | null;
  live_url: string | null;
  max_tickets_per_order: number | null;
  winner_ticket_number: number | null;
  winner_order_ref: string | null;
  winner_phone_masked: string | null;
  winner_video_url: string | null;
  drawn_at: string | null;
  draw_method: string | null;
  prize_delivered: boolean;
  prize_delivered_at: string | null;
  is_featured: boolean;
  is_urgent: boolean;
  urgency_mode?: string | null;
  is_archived: boolean;
  created_at: string;
};

export type SiteSettingsRow = {
  id: number;
  announcement_banner: string | null;
  hero_title: string | null;
  hero_subtitle: string | null;
  support_phone: string | null;
  telegram_url: string | null;
  payment_instructions: string | null;
  updated_at: string;
};

export type OrderRow = {
  id: DatabaseId;
  order_ref: string;
  lottery_id: DatabaseId;
  customer_name: string;
  customer_phone: string;
  payment_method: string;
  transaction_ref: string;
  receipt_url: string | null;
  total_amount: number;
  agent_code: string | null;
  status: string;
  rejection_reason: string | null;
  created_at: string;
};

export type TicketRow = {
  id: DatabaseId;
  order_id: DatabaseId;
  lottery_id: DatabaseId;
  ticket_number: string;
  customer_phone: string;
  status: string;
  created_at: string;
};

export type RecentWinnerRow = {
  id: DatabaseId;
  phone_masked: string;
  prize_amount: number;
  round_name: string | null;
  paid: boolean;
  won_at: string;
  created_at: string;
};

type Table<Row extends Record<string, unknown>> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      lotteries: Table<LotteryRow>;
      orders: Table<OrderRow>;
      tickets: Table<TicketRow>;
      site_settings: Table<SiteSettingsRow>;
      recent_winners: Table<RecentWinnerRow>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
