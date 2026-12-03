use std::collections::{BTreeSet, HashMap, VecDeque};
use std::sync::Mutex;
use unikit_bridge::prelude::*;

#[bridge_type]
#[derive(Clone)]
pub struct Item {
    pub id: String,
    pub name: String,
    pub value: i64,
}

#[bridge_type]
pub struct CreateItemInput {
    pub name: String,
    pub value: i64,
}

#[bridge_type]
pub struct CreateItemOutput {
    pub item: Item,
}

#[bridge_type]
pub struct GetItemInput {
    pub id: String,
}

#[bridge_type]
pub struct GetItemOutput {
    pub item: Option<Item>,
}

#[bridge_type]
pub struct ListItemsInput {
    pub min_value: Option<i64>,
}

#[bridge_type]
pub struct ListItemsOutput {
    pub items: Vec<Item>,
}

#[bridge_type]
pub struct UpdateItemInput {
    pub id: String,
    pub name: Option<String>,
    pub value: Option<i64>,
}

#[bridge_type]
pub struct UpdateItemOutput {
    pub item: Option<Item>,
}

#[bridge_type]
pub struct DeleteItemInput {
    pub id: String,
}

#[bridge_type]
pub struct DeleteItemOutput {
    pub deleted: bool,
}

#[bridge_type]
pub struct GetItemsInput {
    pub ids: Vec<String>,
}

#[bridge_type]
pub struct GetItemsOutput {
    pub items: Vec<Option<Item>>,
}

#[bridge_type]
pub struct ItemSummaryInput {}

#[bridge_type]
pub struct ItemSummaryOutput {
    pub count: u32,
    pub total_value: String,
}

#[bridge_type]
pub struct ItemChangesInput {
    pub since: String,
}

#[bridge_type]
pub struct ItemChangesOutput {
    pub revision: String,
    pub reset: bool,
    pub ids: Vec<String>,
}

const WINDOW: usize = 128;

#[derive(Default)]
struct Store {
    items: HashMap<String, Item>,
    by_value: BTreeSet<(i64, String)>,
    revision: u64,
    total_value: i128,
    changes: VecDeque<String>,
}

impl Store {
    fn record(&mut self, id: String) {
        self.revision += 1;
        if self.changes.len() == WINDOW {
            self.changes.pop_front();
        }
        self.changes.push_back(id);
    }
}

static STORE: std::sync::LazyLock<Mutex<Store>> = std::sync::LazyLock::new(Mutex::default);

#[command]
pub fn get_items(input: GetItemsInput) -> Result<GetItemsOutput> {
    if input.ids.len() > WINDOW {
        return Err(UnikitError::invalid_args(
            "getItems accepts at most 128 IDs",
        ));
    }
    let store = STORE.lock().unwrap();
    let mut remaining = 1024 * 1024;
    let mut items = Vec::with_capacity(input.ids.len());
    for id in input.ids {
        let item = store.items.get(&id);
        if let Some(item) = item {
            let size = item.name.len().saturating_add(item.id.len());
            if size > remaining {
                return Err(UnikitError::custom(
                    "crud.batch_too_large",
                    "getItems exceeds 1 MiB of item strings",
                ));
            }
            remaining -= size;
        }
        items.push(item.cloned());
    }
    Ok(GetItemsOutput { items })
}

#[command]
pub fn item_summary(_: ItemSummaryInput) -> Result<ItemSummaryOutput> {
    let store = STORE.lock().unwrap();
    Ok(ItemSummaryOutput {
        count: u32::try_from(store.items.len()).map_err(UnikitError::internal)?,
        total_value: store.total_value.to_string(),
    })
}

#[command]
pub fn item_changes(input: ItemChangesInput) -> Result<ItemChangesOutput> {
    let since = input
        .since
        .parse::<u64>()
        .map_err(UnikitError::invalid_args)?;
    let store = STORE.lock().unwrap();
    let delta = store.revision.checked_sub(since);
    let valid = delta.filter(|d| *d <= store.changes.len() as u64);
    let ids = valid.map_or_else(Vec::new, |n| {
        store
            .changes
            .iter()
            .skip(store.changes.len() - n as usize)
            .cloned()
            .collect()
    });
    Ok(ItemChangesOutput {
        revision: store.revision.to_string(),
        reset: valid.is_none(),
        ids,
    })
}

#[command]
pub fn create_item(input: CreateItemInput) -> Result<CreateItemOutput> {
    let mut store = STORE.lock().unwrap();
    let item = Item {
        id: format!("{:016x}", store.revision + 1),
        name: input.name,
        value: input.value,
    };
    let id = item.id.clone();
    store.by_value.insert((item.value, id.clone()));
    store.total_value += i128::from(item.value);
    store.items.insert(id.clone(), item.clone());
    store.record(id);
    Ok(CreateItemOutput { item })
}

#[command]
pub fn get_item(input: GetItemInput) -> Result<GetItemOutput> {
    let store = STORE.lock().unwrap();
    Ok(GetItemOutput {
        item: store.items.get(&input.id).cloned(),
    })
}

#[command]
pub fn list_items(input: ListItemsInput) -> Result<ListItemsOutput> {
    let store = STORE.lock().unwrap();
    let items = match input.min_value {
        None => store.items.values().cloned().collect(),
        Some(min) => store
            .by_value
            .range((min, String::new())..)
            .map(|(_, id)| store.items[id].clone())
            .collect(),
    };
    Ok(ListItemsOutput { items })
}

#[command]
pub fn update_item(input: UpdateItemInput) -> Result<UpdateItemOutput> {
    let mut store = STORE.lock().unwrap();
    let updated = if let Some(item) = store.items.get_mut(&input.id) {
        let old_value = item.value;
        if let Some(name) = input.name {
            item.name = name;
        }
        if let Some(value) = input.value {
            item.value = value;
        }
        let updated = item.clone();
        if updated.value != old_value {
            store.total_value += i128::from(updated.value) - i128::from(old_value);
            store.by_value.remove(&(old_value, input.id.clone()));
            store.by_value.insert((updated.value, input.id.clone()));
        }
        store.record(input.id);
        Some(updated)
    } else {
        None
    };
    Ok(UpdateItemOutput { item: updated })
}

#[command]
pub fn delete_item(input: DeleteItemInput) -> Result<DeleteItemOutput> {
    let mut store = STORE.lock().unwrap();
    let removed = store.items.remove(&input.id);
    if let Some(item) = &removed {
        store.total_value -= i128::from(item.value);
        store.by_value.remove(&(item.value, input.id.clone()));
        store.record(input.id);
    }
    Ok(DeleteItemOutput {
        deleted: removed.is_some(),
    })
}

pub fn crud_package() -> Package {
    unikit_bridge::build!(
        "examples.crud",
        create_item,
        get_item,
        list_items,
        update_item,
        delete_item,
        get_items,
        item_summary,
        item_changes
    )
    .done()
}
