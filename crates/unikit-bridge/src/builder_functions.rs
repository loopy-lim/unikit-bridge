/// Declare a crate-local registry for [`#[export]`](crate::export) at the crate root.
/// Call `.exports()` to append its functions in name order after explicit commands.
/// In nested modules, import `crate::UnikitExports` to bring the method into scope.
#[macro_export]
macro_rules! export_scope {
    () => {
        #[doc(hidden)]
        struct __UnikitExport($crate::__private::Export);
        $crate::__private::inventory::collect!(__UnikitExport);

        pub(crate) trait UnikitExports {
            fn exports(self) -> Self;
        }
        impl UnikitExports for $crate::PackageBuilder {
            fn exports(self) -> Self {
                self.__with_exports(
                    $crate::__private::inventory::iter::<__UnikitExport>
                        .into_iter()
                        .map(|entry| &entry.0),
                )
            }
        }
    };
}

impl PackageBuilder {
    #[doc(hidden)]
    pub fn __with_exports(
        mut self,
        exports: impl IntoIterator<Item = &'static crate::__private::Export>,
    ) -> Self {
        self.exports.extend(exports);
        self
    }

    /// Register an unchanged safe synchronous function with zero to twelve arguments.
    ///
    /// The generated TypeScript helper takes positional arguments. A `Result`
    /// returned here remains ordinary data; use [`Self::try_function`] to map errors.
    ///
    /// ```compile_fail
    /// unsafe fn privileged(value: i32) -> i32 { value }
    /// unikit_bridge::Package::builder("app").function("privileged", privileged);
    /// ```
    ///
    /// ```compile_fail
    /// #[unikit_bridge::command(capability = "secret")]
    /// fn privileged(value: i32) -> unikit_bridge::Result<i32> { Ok(value) }
    /// unikit_bridge::Package::builder("app").function("privileged", privileged);
    /// ```
    pub fn function<Args, O, F>(self, name: impl Into<String>, handler: F) -> Self
    where
        Args: DeserializeOwned + JsonSchema + 'static,
        O: Serialize + JsonSchema + 'static,
        F: crate::Function<Args, Output = O>,
    {
        self.register_function(name, F::ARITY, move |args| Ok(handler.call(args)))
    }

    /// Register a fallible ordinary function with an explicit domain error mapper.
    pub fn try_function<Args, O, E, F, M>(
        self,
        name: impl Into<String>,
        handler: F,
        map_error: M,
    ) -> Self
    where
        Args: DeserializeOwned + JsonSchema + 'static,
        O: Serialize + JsonSchema + 'static,
        F: crate::Function<Args, Output = std::result::Result<O, E>>,
        M: Fn(E) -> UnikitError + Send + Sync + 'static,
    {
        self.register_function(name, F::ARITY, move |args| {
            handler.call(args).map_err(&map_error)
        })
    }

    fn register_function<Args, O, F>(
        mut self,
        name: impl Into<String>,
        arity: u8,
        handler: F,
    ) -> Self
    where
        Args: DeserializeOwned + JsonSchema + 'static,
        O: Serialize + JsonSchema + 'static,
        F: Fn(Args) -> crate::Result<O> + Send + Sync + 'static,
    {
        let name = name.into();
        if self.commands.contains_key(&name) {
            panic!("duplicate command registration: '{name}'");
        }
        let mut command = crate::command::build_function_command::<Args, O, _>(
            self.next_command_id,
            handler,
            arity,
        );
        command.raw_handler = None;
        command.raw_input_kinds.clear();
        self.commands.insert(name, command);
        self.next_command_id += 1;
        self
    }
}
