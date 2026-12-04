// kybernos-keychain — the one program that may read the vault key from the macOS Keychain.
//
//   kybernos-keychain get    --service S --account A      prints the stored text on stdout
//   kybernos-keychain set    --service S --account A      reads the text from stdin; refuses to replace an existing item
//   kybernos-keychain delete --service S --account A
//
// Exit codes: 0 done, 2 bad usage, 3 no such item, 4 item already exists, 5 the Keychain refused.
//
// The secret is only ever on stdin / stdout, never in the arguments (a process list shows arguments).
// The item is made with SecItemAdd and no explicit access list, so the Keychain trusts the program that created it: another program of
// the same user (a shell running `security find-generic-password`) is not trusted and macOS asks the person before it hands the value
// over. That is the whole point of this helper, and why the host does not call `security` itself.
import Foundation
import Security

func fail(_ message: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(code)
}

let args = CommandLine.arguments
guard args.count >= 2 else { fail("usage: kybernos-keychain get|set|delete --service S --account A", 2) }
func option(_ name: String) -> String? {
  if let i = args.firstIndex(of: name), i + 1 < args.count { return args[i + 1] }
  return nil
}
guard let service = option("--service"), let account = option("--account"), !service.isEmpty, !account.isEmpty else {
  fail("--service and --account are required", 2)
}

let base: [String: Any] = [
  kSecClass as String: kSecClassGenericPassword,
  kSecAttrService as String: service,
  kSecAttrAccount as String: account,
]

switch args[1] {
case "get":
  var query = base
  query[kSecReturnData as String] = true
  query[kSecMatchLimit as String] = kSecMatchLimitOne
  var out: CFTypeRef?
  let status = SecItemCopyMatching(query as CFDictionary, &out)
  if status == errSecItemNotFound { fail("no such item", 3) }
  guard status == errSecSuccess, let data = out as? Data, let text = String(data: data, encoding: .utf8) else { fail("the Keychain refused", 5) }
  FileHandle.standardOutput.write(text.data(using: .utf8)!)
case "set":
  let input = FileHandle.standardInput.readDataToEndOfFile()
  guard !input.isEmpty else { fail("nothing on stdin", 2) }
  var item = base
  item[kSecValueData as String] = input
  let status = SecItemAdd(item as CFDictionary, nil)
  if status == errSecDuplicateItem { fail("the item already exists", 4) }
  guard status == errSecSuccess else { fail("the Keychain refused", 5) }
case "delete":
  let status = SecItemDelete(base as CFDictionary)
  if status == errSecItemNotFound { fail("no such item", 3) }
  guard status == errSecSuccess else { fail("the Keychain refused", 5) }
default:
  fail("unknown command", 2)
}
