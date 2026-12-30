use std::sync::Arc;
use wgpu::*;
use winit::{event_loop::OwnedDisplayHandle, window::Window};
pub struct Gpu {
    pub window: Arc<Window>,
    instance: Instance,
    surface: Surface<'static>,
    device: Device,
    queue: Queue,
    cfg: SurfaceConfiguration,
    pipeline: RenderPipeline,
    layout: BindGroupLayout,
    sampler: Sampler,
    font: fontdue::Font,
    texture: Texture,
    pixels: Vec<u8>,
    dirty: bool,
    last: Vec<String>,
}
impl Gpu {
    pub async fn new(window: Arc<Window>, display: OwnedDisplayHandle) -> Result<Self, String> {
        let instance = Instance::new(InstanceDescriptor::new_with_display_handle_from_env(
            Box::new(display),
        ));
        let surface = instance
            .create_surface(window.clone())
            .map_err(|e| e.to_string())?;
        let adapter = instance
            .request_adapter(&RequestAdapterOptions {
                compatible_surface: Some(&surface),
                ..Default::default()
            })
            .await
            .map_err(|e| e.to_string())?;
        let (device, queue) = adapter
            .request_device(&DeviceDescriptor::default())
            .await
            .map_err(|e| e.to_string())?;
        let size = window.inner_size();
        let cfg = surface
            .get_default_config(&adapter, size.width.max(1), size.height.max(1))
            .ok_or("No surface configuration")?;
        surface.configure(&device, &cfg);
        let layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("Text mask"),
            entries: &[
                BindGroupLayoutEntry {
                    binding: 0,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Texture {
                        sample_type: TextureSampleType::Float { filterable: true },
                        view_dimension: TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                BindGroupLayoutEntry {
                    binding: 1,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Sampler(SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            bind_group_layouts: &[Some(&layout)],
            ..Default::default()
        });
        let shader = device.create_shader_module(ShaderModuleDescriptor {
            label: None,
            source: ShaderSource::Wgsl(include_str!("draw.wgsl").into()),
        });
        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: None,
            layout: Some(&pipeline_layout),
            vertex: VertexState {
                module: &shader,
                entry_point: Some("vs"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            fragment: Some(FragmentState {
                module: &shader,
                entry_point: Some("fs"),
                targets: &[Some(ColorTargetState {
                    format: cfg.format,
                    blend: None,
                    write_mask: ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            multiview_mask: None,
            cache: None,
        });
        let sampler = device.create_sampler(&SamplerDescriptor::default());
        let font = fontdue::Font::from_bytes(
            include_bytes!("../assets/LiberationSans-Regular.ttf") as &[u8],
            fontdue::FontSettings::default(),
        )
        .map_err(str::to_owned)?;
        let texture = Self::texture(&device, cfg.width, cfg.height);
        Ok(Self {
            window,
            instance,
            surface,
            device,
            queue,
            cfg,
            pipeline,
            layout,
            sampler,
            font,
            texture,
            pixels: Vec::new(),
            dirty: true,
            last: Vec::new(),
        })
    }
    fn texture(device: &Device, w: u32, h: u32) -> Texture {
        device.create_texture(&TextureDescriptor {
            label: Some("Text mask"),
            size: Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: TextureFormat::R8Unorm,
            usage: TextureUsages::COPY_DST | TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
            texture_binding_view_dimension: None,
        })
    }
    pub fn resize(&mut self) {
        let s = self.window.inner_size();
        if s.width == 0 || s.height == 0 {
            return;
        }
        self.cfg.width = s.width;
        self.cfg.height = s.height;
        self.surface.configure(&self.device, &self.cfg);
        self.texture = Self::texture(&self.device, s.width, s.height);
        self.dirty = true;
    }
    fn raster(&mut self, lines: &[String]) {
        let w = self.cfg.width as usize;
        let h = self.cfg.height as usize;
        self.pixels.resize(w * h, 0);
        self.pixels.fill(0);
        // The reader wraps content to 40 characters; width also limits
        // font size so a narrow, tall window does not clip each page.
        let size = (h as f32 / 29.).min((w as f32 - 30.) / 24.).clamp(12., 30.);
        let mut baseline = (size * 1.8) as i32;
        for line in lines {
            let mut x = 20.0f32;
            for ch in line.chars() {
                let (m, b) = self.font.rasterize(ch, size);
                let gx = x as i32 + m.xmin;
                let gy = baseline - m.height as i32 - m.ymin;
                for row in 0..m.height {
                    for col in 0..m.width {
                        let xx = gx + col as i32;
                        let yy = gy + row as i32;
                        if xx >= 0 && yy >= 0 && (xx as usize) < w && (yy as usize) < h {
                            let i = yy as usize * w + xx as usize;
                            self.pixels[i] = self.pixels[i].max(b[row * m.width + col]);
                        }
                    }
                }
                x += m.advance_width;
                if x >= w as f32 - 10. {
                    break;
                }
            }
            baseline += (size * 1.35) as i32;
        }
        self.queue.write_texture(
            TexelCopyTextureInfo {
                texture: &self.texture,
                mip_level: 0,
                origin: Origin3d::ZERO,
                aspect: TextureAspect::All,
            },
            &self.pixels,
            TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(self.cfg.width),
                rows_per_image: Some(self.cfg.height),
            },
            Extent3d {
                width: self.cfg.width,
                height: self.cfg.height,
                depth_or_array_layers: 1,
            },
        );
        self.last = lines.to_vec();
        self.dirty = false;
    }
    pub fn draw(&mut self, lines: &[String]) -> Result<bool, String> {
        let size = self.window.inner_size();
        if size.width == 0 || size.height == 0 {
            return Ok(false);
        }
        if self.dirty || self.last != lines {
            self.raster(lines)
        }
        let frame = match self.surface.get_current_texture() {
            CurrentSurfaceTexture::Success(f) | CurrentSurfaceTexture::Suboptimal(f) => f,
            CurrentSurfaceTexture::Occluded => return Ok(false),
            CurrentSurfaceTexture::Timeout => {
                self.window.request_redraw();
                return Ok(false);
            }
            CurrentSurfaceTexture::Outdated => {
                self.resize();
                self.window.request_redraw();
                return Ok(false);
            }
            CurrentSurfaceTexture::Lost => {
                self.surface = self
                    .instance
                    .create_surface(self.window.clone())
                    .map_err(|e| e.to_string())?;
                self.resize();
                self.window.request_redraw();
                return Ok(false);
            }
            CurrentSurfaceTexture::Validation => return Err("Surface validation error".into()),
        };
        let view = self.texture.create_view(&TextureViewDescriptor::default());
        let bind = self.device.create_bind_group(&BindGroupDescriptor {
            label: None,
            layout: &self.layout,
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: BindingResource::TextureView(&view),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: BindingResource::Sampler(&self.sampler),
                },
            ],
        });
        let target = frame.texture.create_view(&TextureViewDescriptor::default());
        let mut enc = self
            .device
            .create_command_encoder(&CommandEncoderDescriptor::default());
        {
            let mut pass = enc.begin_render_pass(&RenderPassDescriptor {
                label: None,
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: &target,
                    resolve_target: None,
                    depth_slice: None,
                    ops: Operations {
                        load: LoadOp::Clear(Color::BLACK),
                        store: StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &bind, &[]);
            pass.draw(0..3, 0..1);
        }
        self.queue.submit([enc.finish()]);
        self.queue.present(frame);
        Ok(true)
    }
}
