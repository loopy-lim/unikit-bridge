use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

#[test]
fn repeated_sign_ins_keep_grants_and_revocation_session_local() {
    let mut server = Command::new(env!("CARGO_BIN_EXE_unikit-auth-invoke"))
        .arg("--serve")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut input = server.stdin.take().unwrap();
    let mut output = BufReader::new(server.stdout.take().unwrap());
    let mut id = 0;
    let mut call = |command: &str, args: Value, ok: bool| {
        id += 1;
        writeln!(
            input,
            "{}",
            json!({"id": id, "command": command, "args": args})
        )
        .unwrap();
        let mut line = String::new();
        output.read_line(&mut line).unwrap();
        let response: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(response["id"].as_i64(), Some(id));
        assert_eq!(response["ok"].as_bool(), Some(ok), "{command} #{id}");
        if !ok {
            assert!(response["error"]["code"] == "capability.denied");
        }
        response["result"].clone()
    };
    let credentials = || json!({"username": "root", "password": "hunter2"});
    let token = |result: Value| {
        assert!(result["role"] == "admin");
        let token = result["token"].as_str().unwrap();
        assert!(token.starts_with("admin-"));
        token.to_owned()
    };
    let session = |token: &str| json!({"token": token});
    let grant = |token: &str| json!({"token": token, "capability": "admin.stats"});

    let first = token(call("signIn", credentials(), true));
    let second = token(call("signIn", credentials(), true));
    assert!(first != second);
    assert!(call("grant", grant(&first), true)["granted"] == true);
    call("adminStats", session(&first), true);
    call("adminStats", session(&second), false);
    assert!(call("grant", grant(&second), true)["granted"] == true);
    assert!(call("signOut", session(&first), true)["signedOut"] == true);

    let third = token(call("signIn", credentials(), true));
    assert!(third != first && third != second);
    assert!(call("grant", grant(&first), true)["granted"] == false);
    call("adminStats", session(&first), false);
    call("adminStats", session(&third), false);
    call("adminStats", session(&second), true);

    drop(input);
    assert!(server.wait().unwrap().success());
}
