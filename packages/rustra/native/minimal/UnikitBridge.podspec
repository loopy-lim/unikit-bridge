Pod::Spec.new do |s|
  s.name = 'UnikitBridge'
  s.version = '0.1.0'
  s.summary = 'Unikit static frame transport'
  s.homepage = 'https://github.com/loopy-lim/unikit-bridge'
  s.author = 'Unikit contributors'
  s.license = 'MIT'
  s.platforms = { :ios => '15.1' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.prepare_command = 'sh build.sh ios'
  s.vendored_libraries = 'ios/lib/libunikit_rn_minimal.a'
  s.source_files = 'ios/UnikitBridge.mm'
  s.pod_target_xcconfig = {
    'GCC_SYMBOLS_PRIVATE_EXTERN' => 'YES',
    'GCC_INLINES_ARE_PRIVATE_EXTERN' => 'YES',
    'OTHER_CPLUSPLUSFLAGS[config=Release]' => '$(inherited) -Oz -g0',
  }
  s.dependency 'React-jsi'
  s.dependency 'React-Core'
  install_modules_dependencies(s)
end
