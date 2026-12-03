use unikit_crud_example::*;

fn create() -> String {
    create_item(CreateItemInput {
        name: "sample".into(),
        value: i64::MAX,
    })
    .unwrap()
    .item
    .id
}

fn update(id: &str, name: Option<String>, value: Option<i64>) {
    assert!(
        update_item(UpdateItemInput {
            id: id.into(),
            name,
            value,
        })
        .unwrap()
        .item
        .is_some()
    );
}

fn assert_summary(count: u32, total: i128) {
    let summary = item_summary(ItemSummaryInput {}).unwrap();
    assert_eq!(summary.count, count);
    assert_eq!(summary.total_value, total.to_string());
}

#[test]
fn summary_handles_extremes_and_duplicate_reads_respect_the_string_budget() {
    let a = create();
    let b = create();
    assert_summary(2, 2 * i128::from(i64::MAX));
    update(&a, None, Some(i64::MIN));
    assert_summary(2, -1);
    update(&b, None, Some(i64::MIN));
    assert_summary(2, 2 * i128::from(i64::MIN));
    assert!(delete_item(DeleteItemInput { id: b }).unwrap().deleted);
    assert_summary(1, i128::from(i64::MIN));

    const COPIES: usize = 64;
    let mut name = "a".repeat(1024 * 1024 / COPIES - a.len());
    let read = |n| {
        get_items(GetItemsInput {
            ids: vec![a.clone(); n],
        })
    };
    update(&a, Some(name.clone()), None);
    assert_eq!(read(COPIES).unwrap().items.len(), COPIES);
    name.push('b');
    update(&a, Some(name.clone()), None);
    assert!(read(COPIES).is_err());
    let recovered = read(COPIES - 1).unwrap().items;
    assert_eq!(recovered.len(), COPIES - 1);
    for slot in recovered {
        let item = slot.unwrap();
        assert_eq!(item.id, a);
        assert_eq!(item.name, name);
    }
    assert_summary(1, i128::from(i64::MIN));
}
