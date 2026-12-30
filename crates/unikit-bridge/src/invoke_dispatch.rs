impl Package {
    #[inline]
    fn invoke_frame_command(&self, command: &Command, payload: &[u8]) -> crate::Result<Vec<u8>> {
        if let Some(handler) = &command.postcard_handler {
            self.capability_satisfied(command)?;
            return catch_handler_panic(std::panic::catch_unwind(std::panic::AssertUnwindSafe(
                || with_state_context(&self.states, || handler(payload)),
            )));
        }
        match self.invoke_frame_into_command(command, payload, &mut [])? {
            DirectResponse::Buffered(response) => Ok(response),
            DirectResponse::Written(_) => Err(UnikitError::internal(
                "frame handler reported a write to an empty buffer",
            )),
        }
    }

    /// Frame caller-buffer 경로. 정적 postcard command는 호스트가 제공한
    /// slice에 직접 응답을 기록해 Rust heap allocation과 memcpy를 없앤다.
    pub fn invoke_frame_into(
        &self,
        payload: &[u8],
        target: &mut [u8],
    ) -> crate::Result<DirectResponse> {
        if payload.len() < 2 {
            return Err(UnikitError::invalid_args("frame: payload too short"));
        }
        let limit = crate::limits::max_payload_bytes();
        if payload.len() > limit {
            return Err(UnikitError::payload_too_large(payload.len(), limit));
        }
        let command_id = u16::from_le_bytes([payload[0], payload[1]]);

        if self.is_frozen() {
            let command = self
                .frozen_registry
                .get()
                .and_then(|registry| registry.id_to_command.get(command_id as usize))
                .and_then(Option::as_ref)
                .ok_or_else(|| UnikitError::command_not_found(format!("id:{command_id}")))?;
            return self.invoke_frame_into_command(command, payload, target);
        }

        let command = {
            let state = self
                .state
                .read()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            state
                .id_to_command
                .get(&command_id)
                .ok_or_else(|| UnikitError::command_not_found(format!("id:{command_id}")))?
                .clone()
        };
        self.invoke_frame_into_command(command.as_ref(), payload, target)
    }

    pub(crate) fn invoke_scalar_batch(
        &self,
        command_id: u16,
        rows: &mut [[u8; 33]],
    ) -> crate::Result<()> {
        let command = self.command_by_id(command_id)?;
        let Some(handler) = command.frame_into_handler.as_ref() else {
            return Err(UnikitError::invalid_args("missing scalar frame handler"));
        };
        if command.raw_handler.is_none()
            || rows
                .iter()
                .any(|row| !(2..=32).contains(&row[0]) || row[1..3] != command_id.to_le_bytes())
        {
            return Err(UnikitError::invalid_args("invalid scalar batch frame"));
        }
        let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            with_state_context(&self.states, || {
                let mut output = [0u8; 32];
                for row in rows {
                    let frame = &row[1..=usize::from(row[0])];
                    let limit = crate::limits::max_payload_bytes();
                    if frame.len() > limit {
                        return Err(UnikitError::payload_too_large(frame.len(), limit));
                    }
                    self.capability_satisfied(&command)?;
                    let DirectResponse::Written(n @ 8..=32) = handler(frame, &mut output)? else {
                        return Err(UnikitError::internal("invalid scalar batch response"));
                    };
                    row[0] = n as u8;
                    row[1..=n].copy_from_slice(&output[..n]);
                }
                Ok(())
            })
        }));
        catch_handler_panic(outcome)
    }

    #[inline]
    fn invoke_frame_into_command(
        &self,
        command: &Command,
        payload: &[u8],
        target: &mut [u8],
    ) -> crate::Result<DirectResponse> {
        self.capability_satisfied(command)?;
        let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            with_state_context(&self.states, || {
                if let Some(handler) = &command.frame_into_handler {
                    return handler(payload, target);
                }
                invoke_json_frame(command, payload)
            })
        }));
        catch_handler_panic(outcome)
    }
}

#[inline(never)]
fn invoke_json_frame(command: &Command, payload: &[u8]) -> crate::Result<DirectResponse> {
    let params = crate::frame_codec::decode_tier3_json(payload)?;
    let result = (command.invoke)(params)?;
    crate::frame_codec::encode_tier3_json(&result).map(DirectResponse::Buffered)
}

fn catch_handler_panic<R>(
    outcome: std::result::Result<crate::Result<R>, Box<dyn std::any::Any + Send>>,
) -> crate::Result<R> {
    match outcome {
        Ok(result) => result,
        Err(panic) => Err(UnikitError::internal(format!(
            "panic in handler: {}",
            crate::ffi::panic_message(&panic)
        ))),
    }
}
