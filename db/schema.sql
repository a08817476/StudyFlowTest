-- StudyFlow database schema (tables only).
-- This script is idempotent: it can be run multiple times safely.

-- ============================================================================
-- USERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.users
(
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name character varying(100),
    login character varying(50) NOT NULL UNIQUE,
    email character varying(100) NOT NULL UNIQUE,
    password text NOT NULL,
    "group" character varying(50),
    avatar text
);

-- ============================================================================
-- DEADLINES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.deadlines
(
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject character varying(255),
    title character varying(255) NOT NULL,
    date date NOT NULL,
    "time" character varying(10),
    description text,
    tag character varying(50),
    created_at timestamp with time zone DEFAULT now()
);

-- ============================================================================
-- USER <-> DEADLINES (per-user state)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_deadlines
(
    user_id integer NOT NULL,
    deadline_id integer NOT NULL,
    is_owner boolean DEFAULT false,
    personal_status character varying(50),
    completed boolean DEFAULT false,
    CONSTRAINT user_deadlines_pkey PRIMARY KEY (user_id, deadline_id),
    CONSTRAINT fk_user_deadlines_user FOREIGN KEY (user_id)
        REFERENCES public.users (id)
        ON DELETE CASCADE
);

-- ============================================================================
-- FRIENDSHIPS (accepted friends)
-- Stored as one row per pair, ordered (user_id < friend_id).
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.friendships
(
    user_id integer NOT NULL,
    friend_id integer NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT friendships_pkey PRIMARY KEY (user_id, friend_id),
    CONSTRAINT friendships_no_self CHECK (user_id <> friend_id),
    CONSTRAINT friendships_order_check CHECK (user_id < friend_id),
    CONSTRAINT friendships_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES public.users (id) ON DELETE CASCADE,
    CONSTRAINT friendships_friend_id_fkey FOREIGN KEY (friend_id)
        REFERENCES public.users (id) ON DELETE CASCADE
);

-- ============================================================================
-- FRIEND REQUESTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.friend_requests
(
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requester_id integer NOT NULL,
    addressee_id integer NOT NULL,
    status character varying(20) DEFAULT 'pending',
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT friend_requests_unique_pair UNIQUE (requester_id, addressee_id),
    CONSTRAINT friend_requests_no_self CHECK (requester_id <> addressee_id),
    CONSTRAINT friend_requests_requester_fkey FOREIGN KEY (requester_id)
        REFERENCES public.users (id) ON DELETE CASCADE,
    CONSTRAINT friend_requests_addressee_fkey FOREIGN KEY (addressee_id)
        REFERENCES public.users (id) ON DELETE CASCADE
);

-- ============================================================================
-- NOTIFICATIONS (optional)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications
(
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer,
    deadline_id integer,
    message text,
    status character varying(50),
    send_time timestamp without time zone,
    CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id)
        REFERENCES public.users (id)
        ON DELETE CASCADE
);

-- Extend notifications for typed events + dedupe.
ALTER TABLE IF EXISTS public.notifications
    ADD COLUMN IF NOT EXISTS type character varying(50);

ALTER TABLE IF EXISTS public.notifications
    ADD COLUMN IF NOT EXISTS payload jsonb;

ALTER TABLE IF EXISTS public.notifications
    ADD COLUMN IF NOT EXISTS created_at timestamp without time zone DEFAULT timezone('Europe/Moscow', now());

ALTER TABLE IF EXISTS public.notifications
    ADD COLUMN IF NOT EXISTS read_at timestamp without time zone;

ALTER TABLE IF EXISTS public.notifications
    ADD COLUMN IF NOT EXISTS dedupe_key text;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe_key_uidx
    ON public.notifications (dedupe_key)
    WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
    ON public.notifications (user_id)
    WHERE read_at IS NULL AND (status IS NULL OR status <> 'read');

-- ============================================================================
-- SCHEDULE (external sync)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.schedule
(
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    week_number integer NOT NULL,
    day_date date NOT NULL,
    day_type integer NOT NULL,
    lesson_number integer NOT NULL,
    training_id integer,
    lesson_name text,
    start_at timestamp without time zone NOT NULL,
    end_at timestamp without time zone NOT NULL,
    time_range text,
    original_time_title text,
    parity integer,
    lesson_type integer,
    is_stream boolean DEFAULT false,
    duration_pairs integer,
    duration_minutes integer,
    is_division boolean DEFAULT false,
    teacher_name text,
    teacher_id integer,
    auditory_name text,
    is_distant boolean DEFAULT false,
    is_short boolean DEFAULT false,
    is_lecture boolean DEFAULT false,
    sub_info text,
    group_name character varying(50),
    CONSTRAINT schedule_unique_lesson_per_group UNIQUE (day_date, lesson_number, start_at, training_id, group_name)
);

-- ============================================================================
-- SCHEDULE METADATA
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.schedule_metadata
(
    group_name character varying(50) NOT NULL PRIMARY KEY,
    last_updated timestamp with time zone DEFAULT now(),
    CONSTRAINT unique_group_name UNIQUE (group_name)
);
