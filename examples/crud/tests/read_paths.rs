use unikit_crud_example::*;

fn create(name: &str, value: i64) -> Item {
    create_item(CreateItemInput {
        name: name.into(),
        value,
    })
    .unwrap()
    .item
}

struct Changes {
    revision: u64,
    reset: bool,
    ids: Vec<String>,
}

fn changes(since: u64) -> Changes {
    let output = item_changes(ItemChangesInput {
        since: since.to_string(),
    })
    .unwrap();
    Changes {
        revision: output.revision.parse().unwrap(),
        reset: output.reset,
        ids: output.ids,
    }
}

#[test]
fn rejects_invalid_decimal_cursors() {
    for since in ["", "-1", "1.5", "1e3", "18446744073709551616"] {
        assert!(
            item_changes(ItemChangesInput {
                since: since.into()
            })
            .is_err(),
            "{since:?}"
        );
    }
}

fn count() -> u32 {
    item_summary(ItemSummaryInput {}).unwrap().count
}

fn filtered() -> Vec<String> {
    list_items(ListItemsInput {
        min_value: Some(10),
    })
    .unwrap()
    .items
    .into_iter()
    .map(|item| item.id)
    .collect()
}

#[test]
fn reads_stay_coherent_across_mutations_and_journal_rollover() {
    assert_eq!(count(), 0);
    let start = changes(0).revision;
    let low = create("low", 9).id;
    let high = create("high", 10).id;
    assert_eq!(count(), 2);
    assert_eq!(filtered().as_slice(), std::slice::from_ref(&high));
    let missing = "not-an-item".to_owned();
    let ids = vec![high.clone(), missing.clone(), low.clone(), high.clone()];
    let items = get_items(GetItemsInput { ids }).unwrap().items;
    let observed: Vec<_> = items
        .iter()
        .map(|slot| {
            slot.as_ref()
                .map(|i| (i.id.as_str(), i.name.as_str(), i.value))
        })
        .collect();
    assert_eq!(
        observed,
        [
            Some((high.as_str(), "high", 10)),
            None,
            Some((low.as_str(), "low", 9)),
            Some((high.as_str(), "high", 10))
        ]
    );
    assert_eq!(
        get_items(GetItemsInput {
            ids: vec![low.clone(); 128]
        })
        .unwrap()
        .items
        .len(),
        128
    );
    assert!(
        get_items(GetItemsInput {
            ids: vec![low.clone(); 129]
        })
        .is_err()
    );

    let created = changes(start);
    assert!(!created.reset);
    assert_eq!(created.revision, start + 2);
    let mut ids = created.ids;
    ids.sort();
    let mut expected = [low.clone(), high.clone()];
    expected.sort();
    assert_eq!(ids, expected);

    for (id, value) in [(&low, 11), (&high, 8)] {
        update_item(UpdateItemInput {
            id: id.clone(),
            name: None,
            value: Some(value),
        })
        .unwrap();
    }
    assert_eq!(filtered().as_slice(), std::slice::from_ref(&low));
    assert_eq!(count(), 2);
    let updated = changes(created.revision);
    assert!(!updated.reset);
    assert_eq!(updated.revision, created.revision + 2);
    let mut ids = updated.ids;
    ids.sort();
    assert_eq!(ids, expected);
    assert!(
        delete_item(DeleteItemInput { id: low.clone() })
            .unwrap()
            .deleted
    );
    assert!(filtered().is_empty());
    assert_eq!(count(), 1);
    assert!(
        get_items(GetItemsInput {
            ids: vec![low.clone()]
        })
        .unwrap()
        .items[0]
            .is_none()
    );
    let deleted = changes(updated.revision);
    assert!(!deleted.reset);
    assert_eq!(deleted.ids, [low]);
    assert_eq!(deleted.revision, updated.revision + 1);

    assert!(
        !delete_item(DeleteItemInput {
            id: missing.clone()
        })
        .unwrap()
        .deleted
    );
    assert!(
        update_item(UpdateItemInput {
            id: missing,
            name: None,
            value: Some(1)
        })
        .unwrap()
        .item
        .is_none()
    );
    let unchanged = changes(deleted.revision);
    assert_eq!(unchanged.revision, deleted.revision);
    assert!(!unchanged.reset && unchanged.ids.is_empty());
    let boundary = unchanged.revision;
    let mut expected: Vec<_> = (0..128).map(|i| create("window", i).id).collect();
    let window = changes(boundary);
    assert!(!window.reset);
    assert_eq!(window.revision, boundary + 128);
    let mut ids = window.ids;
    ids.sort();
    expected.sort();
    assert_eq!(ids, expected);
    create("rollover", 1);
    let current = boundary + 129;
    for cursor in [boundary, current + 1, 9_007_199_254_740_993, u64::MAX] {
        let reset = changes(cursor);
        assert_eq!(reset.revision, current);
        assert!(reset.reset && reset.ids.is_empty());
    }
    assert_eq!(count(), 130);
}
