import { HomepageConfig, HomepageLayout } from '../types/homepage';
import { isPersistedHomepageConfigId, isPersistedStoreId } from '../utils/homepageConfigId';
import { withRetry } from '../utils/retry';
import { getSupabaseClient } from '../supabaseClient';
import {
  localAutoSaveHomepage,
  localCreateHomepageConfig,
  localDeleteHomepageConfig,
  localGetHomepageConfig,
  localPublishHomepageConfig,
  localUnpublishHomepageConfig,
  localUpdateHomepageLayout,
} from './homepageLocalStore';

/**
 * When true, the editor keeps drafts in localStorage (see VITE_USE_LOCAL_HOMEPAGE_STORE).
 * Public storefronts always read published layout from Supabase regardless of this flag.
 */
export const USE_LOCAL_HOMEPAGE_STORE =
  String(import.meta.env.VITE_USE_LOCAL_HOMEPAGE_STORE || '').toLowerCase() === 'true';

const TABLE = 'store_homepage_configs';

function mapHomepageConfigRow(data: Record<string, unknown>): HomepageConfig {
  return {
    id: data.id as string,
    storeId: data.store_id as string,
    layout: data.layout as HomepageLayout,
    publishedLayout: (data.published_layout as HomepageLayout) || undefined,
    publishedAt: (data.published_at as string) || null,
    createdAt: data.created_at as string,
    updatedAt: data.updated_at as string,
    autoSavedAt: data.auto_saved_at as string | undefined,
  };
}

function stampPublishedLayout(
  layout: HomepageLayout,
  options?: { updatedBy?: string }
): HomepageLayout {
  const websiteConfig = layout.websiteConfig;
  if (!websiteConfig) {
    return layout;
  }
  return {
    ...layout,
    websiteConfig: {
      ...websiteConfig,
      versioning: {
        ...(websiteConfig.versioning || {}),
        publishedAt: new Date().toISOString(),
        updatedBy: options?.updatedBy ?? null,
      },
    },
  };
}

async function fetchHomepageConfigFromCloud(storeId: string, signal?: AbortSignal): Promise<HomepageConfig | null> {
  const client = getSupabaseClient();
  const request = client.from(TABLE).select('*').eq('store_id', storeId);
  if (signal) request.abortSignal(signal);
  const { data, error } = await request.maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch homepage config: ${error.message}`);
  }
  if (!data) return null;
  return mapHomepageConfigRow(data as Record<string, unknown>);
}

/** Public storefront: always load published (live) layout from Supabase — never localStorage. */
export async function getPublishedHomepageConfig(
  storeId: string,
  throwOnError = false
): Promise<Pick<HomepageConfig, 'publishedLayout' | 'publishedAt' | 'layout'> | null> {
  if (!isPersistedStoreId(storeId)) return null;

  try {
    return await withRetry(async () => {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from(TABLE)
        .select('published_layout, published_at, layout')
        .eq('store_id', storeId)
        .maybeSingle();

      if (error) {
        throw new Error(`Failed to fetch published homepage: ${error.message}`);
      }
      if (!data) return null;

      return {
        publishedLayout: (data.published_layout as HomepageLayout) || undefined,
        publishedAt: (data.published_at as string) || null,
        layout: data.layout as HomepageLayout,
      };
    });
  } catch (error) {
    if (throwOnError) throw error;
    return null;
  }
}

async function publishHomepageConfigToCloud(
  storeId: string,
  layout: HomepageLayout,
  options?: { updatedBy?: string }
): Promise<HomepageConfig> {
  const client = getSupabaseClient();
  const { data: existing, error: fetchError } = await client
    .from(TABLE)
    .select('id, layout')
    .eq('store_id', storeId)
    .maybeSingle();

  if (fetchError) {
    throw new Error(fetchError.message || 'Failed to publish homepage config');
  }

  const nextLayout = stampPublishedLayout(
    layout || (existing?.layout as HomepageLayout) || ({ sections: [], theme: {} } as HomepageLayout),
    options
  );
  const publishedAt = new Date().toISOString();

  const patch = {
    layout: nextLayout,
    theme_settings: nextLayout?.theme,
    published_layout: nextLayout,
    published_at: publishedAt,
    updated_at: publishedAt,
  };

  if (existing?.id) {
    const { data, error } = await client
      .from(TABLE)
      .update(patch)
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw new Error(error.message || 'Failed to publish homepage config');
    return mapHomepageConfigRow(data as Record<string, unknown>);
  }

  const { data, error } = await client
    .from(TABLE)
    .insert({
      store_id: storeId,
      ...patch,
    })
    .select()
    .single();
  if (error) throw new Error(error.message || 'Failed to publish homepage config');
  return mapHomepageConfigRow(data as Record<string, unknown>);
}

async function unpublishHomepageConfigOnCloud(storeId: string): Promise<HomepageConfig> {
  const client = getSupabaseClient();
  const { data: existing, error: fetchError } = await client
    .from(TABLE)
    .select('id')
    .eq('store_id', storeId)
    .maybeSingle();

  if (fetchError) throw new Error(fetchError.message || 'Failed to unpublish homepage config');
  if (!existing?.id) throw new Error('Homepage config not found');

  const { data, error } = await client
    .from(TABLE)
    .update({
      published_layout: null,
      published_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', existing.id)
    .select()
    .single();
  if (error) throw new Error(error.message || 'Failed to unpublish homepage config');
  return mapHomepageConfigRow(data as Record<string, unknown>);
}

// One cancellable read for the editor. Only a successful empty result means a new store.
export async function loadEditorConfig(storeId: string, signal: AbortSignal) {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    const local = localGetHomepageConfig(storeId);
    if (local || !isPersistedStoreId(storeId)) return local;
  }
  return fetchHomepageConfigFromCloud(storeId, signal);
}

export async function getHomepageConfig(storeId: string): Promise<HomepageConfig | null> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    const local = localGetHomepageConfig(storeId);
    if (local) return local;
    if (isPersistedStoreId(storeId)) {
      try {
        return await fetchHomepageConfigFromCloud(storeId);
      } catch {
        return null;
      }
    }
    return null;
  }
  return withRetry(() => fetchHomepageConfigFromCloud(storeId));
}

/** Resolve a real config row: use existing id, fetch by store, or create. */
export async function ensureHomepageConfig(
  storeId: string,
  current: HomepageConfig | null | undefined,
  layout: HomepageLayout
): Promise<HomepageConfig> {
  if (current && isPersistedHomepageConfigId(current.id)) {
    return current;
  }

  const existing = await getHomepageConfig(storeId);
  if (existing) return existing;

  try {
    return await createHomepageConfig(storeId, layout);
  } catch (err) {
    const retry = await getHomepageConfig(storeId);
    if (retry) return retry;
    throw err;
  }
}

export async function createHomepageConfig(
  storeId: string,
  layout: HomepageLayout
): Promise<HomepageConfig> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    return localCreateHomepageConfig(storeId, layout);
  }
  return withRetry(async () => {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from(TABLE)
      .insert({
        store_id: storeId,
        layout,
        theme_settings: layout.theme,
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to create homepage config: ${error.message}`);
    }
    return mapHomepageConfigRow(data as Record<string, unknown>);
  });
}

export async function updateHomepageLayout(
  configId: string,
  layout: HomepageLayout
): Promise<HomepageConfig> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    return localUpdateHomepageLayout(configId, layout);
  }
  return withRetry(async () => {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from(TABLE)
      .update({
        layout,
        theme_settings: layout.theme,
        updated_at: new Date().toISOString(),
      })
      .eq('id', configId)
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to update homepage config: ${error.message}`);
    }
    return mapHomepageConfigRow(data as Record<string, unknown>);
  });
}

export async function autoSaveHomepage(
  configId: string,
  layout: HomepageLayout
): Promise<HomepageConfig> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    return localAutoSaveHomepage(configId, layout);
  }
  return withRetry(async () => {
    const client = getSupabaseClient();
    const now = new Date().toISOString();
    const { data, error } = await client
      .from(TABLE)
      .update({
        layout,
        theme_settings: layout.theme,
        updated_at: now,
        auto_saved_at: now,
      })
      .eq('id', configId)
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to auto-save homepage: ${error.message}`);
    }
    return mapHomepageConfigRow(data as Record<string, unknown>);
  });
}

export async function deleteHomepageConfig(configId: string): Promise<void> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    localDeleteHomepageConfig(configId);
    return;
  }
  const client = getSupabaseClient();
  const { error } = await client.from(TABLE).delete().eq('id', configId);
  if (error) {
    throw new Error(error.message || 'Failed to delete config');
  }
}

export async function duplicateHomepageConfig(
  configId: string,
  newStoreId: string
): Promise<HomepageConfig> {
  const existing = await getHomepageConfig(configId);
  if (!existing) throw new Error('Homepage config not found');
  return createHomepageConfig(newStoreId, existing.layout);
}

export async function publishHomepageConfig(
  configId: string,
  layout: HomepageLayout,
  options?: { updatedBy?: string }
): Promise<HomepageConfig> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    const local = localPublishHomepageConfig(configId, layout, options);
    if (isPersistedStoreId(local.storeId)) {
      await publishHomepageConfigToCloud(local.storeId, layout || local.layout, options);
    }
    return local;
  }

  const client = getSupabaseClient();
  const { data: row, error: rowError } = await client
    .from(TABLE)
    .select('store_id')
    .eq('id', configId)
    .maybeSingle();
  if (rowError || !row?.store_id) {
    throw new Error(rowError?.message || 'Homepage config not found');
  }
  return publishHomepageConfigToCloud(row.store_id as string, layout, options);
}

export async function unpublishHomepageConfig(configId: string): Promise<HomepageConfig> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    const local = localUnpublishHomepageConfig(configId);
    if (isPersistedStoreId(local.storeId)) {
      await unpublishHomepageConfigOnCloud(local.storeId);
    }
    return local;
  }

  const client = getSupabaseClient();
  const { data: row, error: rowError } = await client
    .from(TABLE)
    .select('store_id')
    .eq('id', configId)
    .maybeSingle();
  if (rowError || !row?.store_id) {
    throw new Error(rowError?.message || 'Homepage config not found');
  }
  return unpublishHomepageConfigOnCloud(row.store_id as string);
}

// One compare-and-set for both draft and publication. A stale tab cannot publish over another edit.
export async function commitEditorLayout(config: HomepageConfig, layout: HomepageLayout,
  kind: 'draft' | 'auto' | 'publish', updatedBy?: string): Promise<HomepageConfig> {
  if (USE_LOCAL_HOMEPAGE_STORE) {
    if (kind === 'auto') return autoSaveHomepage(config.id, layout);
    const draft = await updateHomepageLayout(config.id, layout);
    return kind === 'publish' ? publishHomepageConfig(config.id, layout, { updatedBy }) : draft;
  }
  if (!config.updatedAt) throw new Error('Missing draft version. Reopen the editor before saving.');
  const now = new Date(Math.max(Date.now(), Date.parse(config.updatedAt) + 1)).toISOString();
  const next = kind === 'publish' ? stampPublishedLayout(layout, { updatedBy }) : layout;
  const { data, error } = await getSupabaseClient().from(TABLE)
    .update({ layout: next, theme_settings: next.theme, updated_at: now,
      ...(kind === 'auto' ? { auto_saved_at: now } : {}),
      ...(kind === 'publish' ? { published_layout: next, published_at: now } : {}) })
    .eq('id', config.id).eq('store_id', config.storeId).eq('updated_at', config.updatedAt)
    .select('updated_at,auto_saved_at,published_at').maybeSingle();
  if (error) throw new Error('Save unconfirmed. Keep this tab open and check the saved draft before retrying.');
  if (!data) throw new Error('The saved version changed. Keep this tab open and compare your edits in a second tab.');
  return { ...config, layout: next, updatedAt: data.updated_at, autoSavedAt: data.auto_saved_at,
    publishedAt: data.published_at, ...(kind === 'publish' ? { publishedLayout: next } : {}) };
}
