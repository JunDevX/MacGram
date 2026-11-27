use std::io;

use aes::cipher::generic_array::GenericArray;
use aes::cipher::{BlockEncrypt, KeyInit};
use aes::Aes256;
use grammers_mtproto::transport::{Error as TransportError, Transport, UnpackedOffset};
use grammers_mtproto::DequeBuffer;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const TAG_INTERMEDIATE: [u8; 4] = [0xee, 0xee, 0xee, 0xee];

pub struct MtProxyTransport;

impl MtProxyTransport {
    pub fn new() -> Self {
        Self
    }
}

impl Default for MtProxyTransport {
    fn default() -> Self {
        Self::new()
    }
}

impl Transport for MtProxyTransport {
    fn pack(&mut self, buffer: &mut DequeBuffer<u8>) {
        let len = buffer.len();
        buffer.extend_front(&(len as i32).to_le_bytes());
    }

    fn unpack(&mut self, buffer: &mut [u8]) -> Result<UnpackedOffset, TransportError> {
        if buffer.len() < 4 {
            return Err(TransportError::MissingBytes);
        }
        let len = i32::from_le_bytes(buffer[0..4].try_into().unwrap());
        if (buffer.len() as i32) < len {
            return Err(TransportError::MissingBytes);
        }
        if len <= 4 {
            if len >= 4 && buffer.len() >= 8 {
                let data = i32::from_le_bytes(buffer[4..8].try_into().unwrap());
                return Err(TransportError::BadStatus {
                    status: (-data) as u32,
                });
            }
            return Err(TransportError::BadLen { got: len });
        }
        let len = len as usize;
        Ok(UnpackedOffset {
            data_range: 4..4 + len,
            next_offset: 4 + len,
        })
    }
}

struct Ctr {
    cipher: Aes256,
    counter: [u8; 16],
    block: [u8; 16],
    pos: usize,
}

impl Ctr {
    fn new(key: &[u8], iv: &[u8; 16]) -> Self {
        let cipher = Aes256::new(GenericArray::from_slice(key));
        Self {
            cipher,
            counter: *iv,
            block: [0u8; 16],
            pos: 16,
        }
    }

    fn apply(&mut self, data: &mut [u8]) {
        for byte in data {
            if self.pos == 16 {
                let mut block = GenericArray::clone_from_slice(&self.counter);
                self.cipher.encrypt_block(&mut block);
                self.block.copy_from_slice(&block);
                for index in (0..16).rev() {
                    self.counter[index] = self.counter[index].wrapping_add(1);
                    if self.counter[index] != 0 {
                        break;
                    }
                }
                self.pos = 0;
            }
            *byte ^= self.block[self.pos];
            self.pos += 1;
        }
    }

    fn skip(&mut self, count: usize) {
        let mut zeros = vec![0u8; count];
        self.apply(&mut zeros);
    }
}

fn sha256(value: &[u8]) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(value);
    hasher.finalize().into()
}

fn random_bytes(count: usize) -> Vec<u8> {
    let mut out = vec![0u8; count];
    let _ = getrandom::fill(&mut out);
    out
}

fn dc_for(host: &str) -> i32 {
    match host {
        "149.154.175.50" | "149.154.175.53" => 1,
        "149.154.167.50" | "149.154.167.51" => 2,
        "149.154.175.100" => 3,
        "149.154.167.91" | "149.154.167.92" => 4,
        "91.108.56.130" | "91.108.56.100" => 5,
        _ => 2,
    }
}

fn handshake(secret: &[u8], dc: i32) -> (Vec<u8>, Ctr, Ctr) {
    let mut init = random_bytes(64);
    while init[0] == 0xef
        || init[0..4] == *b"HEAD"
        || init[0..4] == *b"POST"
        || init[0..4] == *b"GET "
        || init[0..4] == *b"OPTI"
    {
        init = random_bytes(64);
    }

    let mut key = sha256(&[&init[8..40], secret].concat());
    let mut iv = [0u8; 16];
    iv.copy_from_slice(&init[40..56]);
    let mut encryptor = Ctr::new(&key, &iv);

    init[56..60].copy_from_slice(&TAG_INTERMEDIATE);
    init[60..62].copy_from_slice(&(dc as i16).to_le_bytes());
    init[62..64].copy_from_slice(&random_bytes(2));

    let mut full = init.clone();
    encryptor.apply(&mut full);
    init[56..64].copy_from_slice(&full[56..64]);

    let mut reversed = [0u8; 48];
    for index in 0..48 {
        reversed[index] = init[55 - index];
    }
    key = sha256(&[&reversed[..32], secret].concat());
    let mut dec_iv = [0u8; 16];
    dec_iv.copy_from_slice(&reversed[32..48]);
    let decryptor = Ctr::new(&key, &dec_iv);

    (init, encryptor, decryptor)
}

async fn pipe<R, W>(mut reader: R, mut writer: W, cipher: &mut Ctr) -> io::Result<()>
where
    R: AsyncRead + Unpin,
    W: AsyncWrite + Unpin,
{
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let read = reader.read(&mut buffer).await?;
        if read == 0 {
            break;
        }
        cipher.apply(&mut buffer[..read]);
        writer.write_all(&buffer[..read]).await?;
    }
    let _ = writer.shutdown().await;
    Ok(())
}

async fn read_socks_target(client: &mut TcpStream) -> Result<String, String> {
    let mut head = [0u8; 2];
    client
        .read_exact(&mut head)
        .await
        .map_err(|err| format!("SOCKS5: {err}"))?;
    let mut methods = vec![0u8; head[1] as usize];
    client
        .read_exact(&mut methods)
        .await
        .map_err(|err| format!("SOCKS5: {err}"))?;
    client
        .write_all(&[0x05, 0x00])
        .await
        .map_err(|err| format!("SOCKS5: {err}"))?;

    let mut request = [0u8; 4];
    client
        .read_exact(&mut request)
        .await
        .map_err(|err| format!("SOCKS5: {err}"))?;
    let host = match request[3] {
        0x01 => {
            let mut addr = [0u8; 4];
            client
                .read_exact(&mut addr)
                .await
                .map_err(|err| format!("SOCKS5: {err}"))?;
            format!("{}.{}.{}.{}", addr[0], addr[1], addr[2], addr[3])
        }
        0x03 => {
            let mut len = [0u8; 1];
            client
                .read_exact(&mut len)
                .await
                .map_err(|err| format!("SOCKS5: {err}"))?;
            let mut name = vec![0u8; len[0] as usize];
            client
                .read_exact(&mut name)
                .await
                .map_err(|err| format!("SOCKS5: {err}"))?;
            String::from_utf8_lossy(&name).to_string()
        }
        _ => return Err("SOCKS5: неверный тип адреса".to_string()),
    };
    let mut port = [0u8; 2];
    client
        .read_exact(&mut port)
        .await
        .map_err(|err| format!("SOCKS5: {err}"))?;
    let _ = port;
    Ok(host)
}

async fn handle(
    mut client: TcpStream,
    host: String,
    port: u16,
    secret: Vec<u8>,
) -> Result<(), String> {
    let target = read_socks_target(&mut client).await?;
    let mut upstream = TcpStream::connect((host.as_str(), port))
        .await
        .map_err(|err| format!("MTProxy: {err}"))?;
    let dc = dc_for(&target);
    let (header, mut encryptor, mut decryptor) = handshake(&secret, dc);
    upstream
        .write_all(&header)
        .await
        .map_err(|err| format!("MTProxy: {err}"))?;
    client
        .write_all(&[0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0])
        .await
        .map_err(|err| format!("SOCKS5: {err}"))?;

    let (client_read, client_write) = client.into_split();
    let (upstream_read, upstream_write) = upstream.into_split();
    let up = pipe(client_read, upstream_write, &mut encryptor);
    let down = pipe(upstream_read, client_write, &mut decryptor);
    tokio::select! {
        result = up => result.map_err(|err| err.to_string())?,
        result = down => result.map_err(|err| err.to_string())?,
    }
    Ok(())
}

pub async fn start(host: &str, port: u16, secret_hex: &str) -> Result<u16, String> {
    let secret = parse_secret(secret_hex)?;
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|err| format!("MTProxy: {err}"))?;
    let local = listener
        .local_addr()
        .map_err(|err| format!("MTProxy: {err}"))?
        .port();
    let host = host.to_string();
    tokio::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                break;
            };
            let host = host.clone();
            let secret = secret.clone();
            tokio::spawn(async move {
                let _ = handle(stream, host, port, secret).await;
            });
        }
    });
    Ok(local)
}

fn parse_secret(value: &str) -> Result<Vec<u8>, String> {
    let clean = value.trim();
    if clean.len() % 2 != 0 || !clean.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("MTProxy secret должен быть hex-строкой".to_string());
    }
    (0..clean.len())
        .step_by(2)
        .map(|index| {
            u8::from_str_radix(&clean[index..index + 2], 16).map_err(|err| err.to_string())
        })
        .collect()
}
