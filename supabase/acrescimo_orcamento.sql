-- Custo de emissão (IA, boleto e nota): todo orçamento NOVO nasce com R$ 10 diluídos no preço. Os que já existem ficam em 0 e não mudam de valor.
-- A regra de qual linha recebe é a mesma de precosFinais() em lib/format.js.
alter table public.orcamentos add column if not exists acrescimo numeric not null default 0 check (acrescimo >= 0);
alter table public.rv_orcamentos add column if not exists acrescimo numeric not null default 0 check (acrescimo >= 0);
alter table public.orcamentos alter column acrescimo set default 10;
alter table public.rv_orcamentos alter column acrescimo set default 10;

-- Quanto do acréscimo cabe a este item: tudo no primeiro com mão de obra (sem mão de obra, no primeiro com material).
create or replace function public.acrescimo_do_item(p_item uuid, p_orcamento uuid)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select case when p_item = (
    select i.id from public.orcamento_itens i
     where i.orcamento_id = p_orcamento and (coalesce(i.mo,0) > 0 or coalesce(i.ma,0) > 0)
     order by (coalesce(i.mo,0) > 0) desc, i.ordem, i.id limit 1)
  then (select o.acrescimo from public.orcamentos o where o.id = p_orcamento) else 0 end
$$;
revoke all on function public.acrescimo_do_item(uuid, uuid) from public, anon, authenticated;

create or replace function public.total_orcamento_interno(p_id uuid)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select coalesce((
    select sum(public.arredonda_cima(coalesce(i.mo,0) * f.fator) + public.arredonda_cima(coalesce(i.ma,0) * f.fator) + public.acrescimo_do_item(i.id, p_id))
    from public.orcamento_itens i
    cross join (select 1 + coalesce((select o.margem_percentual from public.orcamentos o where o.id = p_id), 0) / 100 as fator) f
    where i.orcamento_id = p_id
  ), 0)
$$;

create or replace function public.renova_itens_orcamento(p_id uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('ambiente', i.ambiente, 'servico', i.servico, 'descricao', i.descricao,
           'valor', public.arredonda_cima(coalesce(i.mo,0) * f.fator) + public.arredonda_cima(coalesce(i.ma,0) * f.fator) + public.acrescimo_do_item(i.id, p_id)) order by i.ordem, i.id), '[]'::jsonb)
    from public.orcamento_itens i
   cross join (select 1 + coalesce((select o.margem_percentual from public.orcamentos o where o.id = p_id), 0) / 100 as fator) f
   where i.orcamento_id = p_id
$$;

create or replace view public.orcamento_itens_cliente as
  select i.id, i.orcamento_id, i.ambiente, i.servico, i.descricao, i.ordem,
         case when vejo_valores_do_orcamento(i.orcamento_id)
              then arredonda_cima(coalesce(i.mo,0) * (1 + coalesce(o.margem_percentual,0) / 100)) + arredonda_cima(coalesce(i.ma,0) * (1 + coalesce(o.margem_percentual,0) / 100))
                   + case when i.id = (select x.id from orcamento_itens x where x.orcamento_id = i.orcamento_id and (coalesce(x.mo,0) > 0 or coalesce(x.ma,0) > 0)
                                        order by (coalesce(x.mo,0) > 0) desc, x.ordem, x.id limit 1) then o.acrescimo else 0 end
              else null::numeric end as preco
    from orcamento_itens i join orcamentos o on o.id = i.orcamento_id
   where o.cliente_id = current_cliente_id();
